export const site : any = {
    name : 'Mag Shoppy',
    instagram:'mag.shoppy',
    phone:"9656160947",
    google_map:"",
    email:"fashionshoes110@gmail.com",
    address:"India (based in kerala)",
    social : {
        instagram:'mag.shoppy',
        whatsapp:'9656160947'
    }
}
export type CheckoutMode = "razorpay" | "whatsapp";

// Anything other than "whatsapp" falls back to the payment gateway.
// NEXT_PUBLIC_ vars are inlined at build time, so there is zero runtime cost.
export const checkoutMode: CheckoutMode =
  process.env.NEXT_PUBLIC_CHECKOUT_MODE === "whatsapp" ? "whatsapp" : "razorpay";
