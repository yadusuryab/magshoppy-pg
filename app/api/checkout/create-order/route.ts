  import { NextRequest, NextResponse } from "next/server";
  import Razorpay from "razorpay";
  import { serverClient } from "@/lib/sanity-server";
  import { priceCart, generateOrderId } from "@/lib/checkout-pricing";
  import { validateCustomer } from "@/lib/checkout-validation";
  import { getOutsideKeralaCharge } from "@/lib/checkout-utils";
  import { resolveCustomAddons } from "@/lib/checkout-addons";

  export const runtime = "nodejs";

  const razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID!,
    key_secret: process.env.RAZORPAY_KEY_SECRET!,
  });

  export async function POST(req: NextRequest) {
    try {
      const body = await req.json();
      const {
        lines,
        customerDetails,
        shippingMethod,
        addShoeCleaner,
        freeSocksOffer,
      } = body ?? {};

      // Anything other than "one-pair" is treated as two pair (original behavior)
      const offerType = body?.offerType === "one-pair" ? "one-pair" : "two-pair";
      const isOnePair = offerType === "one-pair";

      // ---- 1. Validate inputs ----
      if (!Array.isArray(lines) || lines.length === 0) {
        return NextResponse.json({ error: "Cart is empty" }, { status: 400 });
      }

      // One pair offer: exactly one paid line, never a free item
      if (isOnePair && (lines.length !== 1 || lines[0]?.isFreeItem)) {
        return NextResponse.json(
          { error: "Invalid one pair order" },
          { status: 400 },
        );
      }

      if (shippingMethod !== "online" && shippingMethod !== "cod") {
        return NextResponse.json(
          { error: "Invalid shipping method" },
          { status: 400 },
        );
      }
      const custErrors = validateCustomer(customerDetails ?? {});
      if (custErrors.length) {
        return NextResponse.json(
          { error: "Invalid customer details", details: custErrors },
          { status: 400 },
        );
      }

      // ---- 2. Re-price server-side ----
      const priced = await priceCart(serverClient, lines, {
        shippingMethod,
        addShoeCleaner: !!addShoeCleaner,
        offerType,
      } as Parameters<typeof priceCart>[2] & { offerType: typeof offerType });

      // Debug: remove once sizes are confirmed saving
      console.log("[create-order] lines:", JSON.stringify(lines));
      console.log("[create-order] priced.items:", JSON.stringify(priced.items));

      // custom add-ons: prices always come from Sanity, never the client
      const addons = await resolveCustomAddons(serverClient, body.customAddonKeys);
      if (addons.missing) {
        return NextResponse.json(
          {
            error:
              "An add-on in your cart is no longer available. Please review your order.",
          },
          { status: 400 },
        );
      }

      // +₹100 prepaid shipping for addresses outside Kerala (never for COD)
      const outsideKeralaCharge = getOutsideKeralaCharge(
        customerDetails.state,
        shippingMethod,
      );
      const shippingCharge = priced.shippingCharge + outsideKeralaCharge;
      const totalAmount = priced.totalAmount + outsideKeralaCharge + addons.total;
      // Prepaid pays add-ons now; COD collects them on delivery
      const paymentAmount =
        priced.paymentAmount +
        outsideKeralaCharge +
        (priced.isCod ? 0 : addons.total);
      const remainingAmount =
        priced.remainingAmount + (priced.isCod ? addons.total : 0);

      // Size never gets lost: if priceCart drops it, use what the client sent
      const sizeFor = (it: any): string => {
        if (it?.size) return String(it.size);
        const match = (lines as any[]).find(
          (l) =>
            l?.productId === it?.productId &&
            !!l?.isFreeItem === !!it?.isFreeItem,
        );
        return String(match?.size ?? match?.selectedSize ?? "");
      };

      // ---- 3. Create Sanity order (payment pending) ----
      const orderId = generateOrderId();
      const sanityDoc = {
        _type: "order",
        orderId,
        offerType,
        items: priced.items.map((it) => {
          const size = sizeFor(it);
          return {
            // includes free/paid so two identical pairs never share a key
            _key: `${it.productId}-${size}-${it.isFreeItem ? "free" : "paid"}`,
            _type: "orderItem",
            productId: it.productId,
            productName: it.productName,
            imageUrl: it.imageUrl,
            size,
            price: it.price,
            isFreeItem: it.isFreeItem,
          };
        }),
        customerName: customerDetails.name,
        instagramId: customerDetails.instagramId || "",
        contact1: customerDetails.contact1,
        contact2: customerDetails.contact2 || "",
        address: customerDetails.address,
        district: customerDetails.district,
        state: customerDetails.state,
        pincode: customerDetails.pincode,
        landmark: customerDetails.landmark || "",
        shippingMethod,
        shoeCleanerAddon: !!addShoeCleaner,
        freeSocksOffer: !!freeSocksOffer,
        customAddons: addons.items.map((a) => ({
          _key: a._key,
          _type: "orderAddon",
          title: a.title,
          price: a.price,
        })),
        customAddonsTotal: addons.total,
        subtotal: priced.subtotal,
        shippingCharge,
        totalAmount,
        expectedDeliveryLabel: body.expectedDeliveryLabel || "",
        paymentStatus: "pending",
        fulfillmentStatus: "pending",
        createdAt: new Date().toISOString(),
      };
      const created = await serverClient.create(sanityDoc);

      // ---- 4. Create Razorpay order ----
      const rzpOrder = await razorpay.orders.create({
        amount: paymentAmount * 100,
        currency: "INR",
        receipt: orderId,
        notes: {
          sanityOrderId: created._id,
          sanityOrderId_human: orderId,
          offerType,
          isCod: String(priced.isCod),
          remainingAmount: String(remainingAmount),
          outsideKeralaCharge: String(outsideKeralaCharge),
          customAddonsTotal: String(addons.total),
        },
      });

      // ---- 5. Save Razorpay order id on Sanity order ----
      await serverClient
        .patch(created._id)
        .set({ razorpayOrderId: rzpOrder.id })
        .commit();

      return NextResponse.json({
        orderId: created._id,
        humanOrderId: orderId,
        razorpayOrder: {
          id: rzpOrder.id,
          amount: rzpOrder.amount,
          currency: rzpOrder.currency,
        },
        // returned for display only: never trust these on later requests
        paymentAmount,
        totalAmount,
        remainingAmount,
      });
    } catch (e: any) {
      console.error("[checkout/create-order]", e);
      return NextResponse.json(
        { error: e.message || "Could not create order" },
        { status: 500 },
      );
    }
  }