import { NextRequest, NextResponse } from "next/server";
import { serverClient } from "@/lib/sanity-server";
import { priceCart, generateOrderId } from "@/lib/checkout-pricing";
import { validateCustomer } from "@/lib/checkout-validation";
import { getOutsideKeralaCharge } from "@/lib/checkout-utils";
import { resolveCustomAddons } from "@/lib/checkout-addons";

export const runtime = "nodejs";

// Only enabled on the WhatsApp deployment (sale.magshoppy.in)
export async function POST(req: NextRequest) {
  if (process.env.NEXT_PUBLIC_CHECKOUT_MODE !== "whatsapp") {
    return NextResponse.json({ error: "Not available" }, { status: 404 });
  }

  try {
    const body = await req.json();
    const { lines, customerDetails, shippingMethod, addShoeCleaner, freeSocksOffer } =
      body ?? {};
    const offerType = body?.offerType === "one-pair" ? "one-pair" : "two-pair";

    if (!Array.isArray(lines) || lines.length === 0) {
      return NextResponse.json({ error: "Cart is empty" }, { status: 400 });
    }
    if (shippingMethod !== "online" && shippingMethod !== "cod") {
      return NextResponse.json({ error: "Invalid shipping method" }, { status: 400 });
    }
    const custErrors = validateCustomer(customerDetails ?? {});
    if (custErrors.length) {
      return NextResponse.json(
        { error: "Invalid customer details", details: custErrors },
        { status: 400 },
      );
    }

    // Same server-side pricing as the gateway site
    const priced = await priceCart(serverClient, lines, {
      shippingMethod,
      addShoeCleaner: !!addShoeCleaner,
      offerType,
    } as Parameters<typeof priceCart>[2] & { offerType: typeof offerType });

    // Debug: remove once sizes are confirmed saving
    console.log("[whatsapp-order] lines:", JSON.stringify(lines));
    console.log("[whatsapp-order] priced.items:", JSON.stringify(priced.items));

    // Custom add-ons: prices always come from Sanity, never the client
    const addons = await resolveCustomAddons(serverClient, body.customAddonKeys);
    if (addons.missing) {
      return NextResponse.json(
        { error: "An add-on in your cart is no longer available. Please review your order." },
        { status: 400 },
      );
    }

    // Remove these two lines if the sale site should NOT charge outside Kerala
    const outsideKeralaCharge = getOutsideKeralaCharge(customerDetails.state, shippingMethod);
    const totalAmount = priced.totalAmount + outsideKeralaCharge + addons.total;
    const shippingCharge = priced.shippingCharge + outsideKeralaCharge;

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

    // "WA-" prefix marks WhatsApp orders (filterable in admin, no schema change)
    const orderId = `WA-${generateOrderId()}`;
    const created = await serverClient.create({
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
    });

    return NextResponse.json({
      orderId: created._id,
      humanOrderId: orderId,
      subtotal: priced.subtotal,
      shippingCharge,
      customAddons: addons.items,
      customAddonsTotal: addons.total,
      totalAmount,
    });
  } catch (e: any) {
    console.error("[checkout/whatsapp-order]", e);
    return NextResponse.json(
      { error: e.message || "Could not create order" },
      { status: 500 },
    );
  }
}