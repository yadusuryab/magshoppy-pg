import { NextRequest, NextResponse } from "next/server";
import { client } from "@/sanityClient";

export async function GET(request: NextRequest) {
  const orderId = request.nextUrl.searchParams.get("order_id");

  if (!orderId) {
    return NextResponse.json({ error: "Missing order_id" }, { status: 400 });
  }

  try {
    const order = await client.fetch(
      `*[_type == "order" && orderId == $orderId && paymentStatus == "paid"][0]{
        orderId,
        items[]{ productName, size, price, isFreeItem, imageUrl },
        customerName,
        contact1,
        address,
        district,
        state,
        pincode,
        landmark,
        shippingMethod,
        shoeCleanerAddon,
        freeSocksOffer,
        subtotal,
        shippingCharge,
        totalAmount,
        expectedDeliveryLabel,
        razorpayPaymentId,
        paymentStatus,
        fulfillmentStatus,
        createdAt
      }`,
      { orderId },
    );

    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    return NextResponse.json({ order });
  } catch (err) {
    console.error("Order lookup error:", err);
    return NextResponse.json({ error: "Lookup failed" }, { status: 500 });
  }
}