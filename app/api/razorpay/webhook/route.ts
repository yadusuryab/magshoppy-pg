// app/api/razorpay/webhook/route.ts
import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { serverClient } from "@/lib/sanity-server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const raw = await req.text();
  const signature = req.headers.get("x-razorpay-signature") || "";

  const expected = crypto
    .createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET!)
    .update(raw)
    .digest("hex");

  const sigOk =
    signature.length === expected.length &&
    crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));

  console.log("[webhook] hit, sigOk:", sigOk);
  if (!sigOk) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const event = JSON.parse(raw);
  const payment = event?.payload?.payment?.entity;
  console.log("[webhook] event:", event.event, "order_id:", payment?.order_id);
  if (!payment?.order_id) return NextResponse.json({ ok: true });

  const razorpayOrderId = payment.order_id;
  const razorpayPaymentId = payment.id;
  const sanityOrderId = payment.notes?.sanityOrderId;

  const order = sanityOrderId
    ? await serverClient.fetch(
        `*[_type == "order" && _id == $id][0]{ _id, paymentStatus }`,
        { id: sanityOrderId }
      )
    : await serverClient.fetch(
        `*[_type == "order" && razorpayOrderId == $rid][0]{ _id, paymentStatus }`,
        { rid: razorpayOrderId }
      );

  console.log("[webhook] found order:", order);
  if (!order) return NextResponse.json({ ok: true });

  if (event.event === "payment.captured") {
    if (order.paymentStatus === "paid") {
      console.log("[webhook] already paid (verify route got there first)");
    } else {
      await serverClient
        .patch(order._id)
        .set({
          paymentStatus: "paid",
          razorpayPaymentId,
          paidAt: new Date().toISOString(),
          paidVia: "webhook",
        })
        .commit();
      console.log("[webhook] marked paid");
    }
  }

  // Never let a late failure overwrite a paid order
  if (event.event === "payment.failed" && order.paymentStatus !== "paid") {
    await serverClient
      .patch(order._id)
      .set({
        paymentStatus: "failed",
        razorpayPaymentId,
        failedAt: new Date().toISOString(),
      })
      .commit();
    console.log("[webhook] marked failed");
  }

  return NextResponse.json({ ok: true });
}