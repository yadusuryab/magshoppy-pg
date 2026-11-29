"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Loader2,
  ShoppingBag,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  SprayCan,
  Star,
  Zap,
  Check,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { CustomerDetailsForm } from "@/components/checkout/checkout-form";
import { site, checkoutMode } from "@/lib/site-config";
import { getOutsideKeralaCharge } from "@/lib/checkout-utils";
import { client } from "@/sanity/lib/client";

interface CartItem {
  _id: string;
  selectedSize: string;
  price: number;
  image?: string;
  imageUrl?: string;
  images?: Array<{ asset: { url: string } }>;
  buyOneGetOne?: boolean;
  freeProduct?: CartItem;
}

interface CustomAddon {
  _key: string;
  title: string;
  description?: string;
  price: number;
  isActive?: boolean;
  imageUrl?: string | null;
}

interface SiteSettings {
  freeSocksOffer: boolean;
  shoeCleanerAddon: boolean;
  customAddons: CustomAddon[];
}

type CheckoutStep = "payment" | "details";

// Resolved at build time: the unused branch is dead code on each deployment.
const IS_WHATSAPP = checkoutMode === "whatsapp";

const BASE_PRICE = 1499;
const COD_CHARGE = 300;
const SHOE_CLEANER_PRICE = 80;
const DELIVERY_LABEL = "5–7 days";

const SETTINGS_QUERY = `*[_type == "settings"][0]{
  freeSocksOffer,
  shoeCleanerAddon,
  customAddons[]{ _key, title, description, price, isActive, "imageUrl": image.asset->url }
}`;

const REQUIRED_FIELDS = [
  "name",
  "contact1",
  "address",
  "district",
  "state",
  "pincode",
] as const;

const getProductImageUrl = (product: any): string => {
  if (!product) return "/placeholder-image.jpg";
  const url =
    product.image ||
    product.imageUrl ||
    product.images?.[0]?.asset?.url ||
    product.images?.[0]?.url ||
    "";
  if (!url) return "/placeholder-image.jpg";
  if (url.includes("cloudinary.com"))
    return url.replace("/upload/", "/upload/w_200,h_200,q_50,f_auto/");
  return url;
};

export default function CheckoutPage() {
  const router = useRouter();
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [shippingMethod, setShippingMethod] = useState<"online" | "cod">(
    "online",
  );
  const [addShoeCleaner, setAddShoeCleaner] = useState(false);
  const [currentStep, setCurrentStep] = useState<CheckoutStep>("payment");
  const [settings, setSettings] = useState<SiteSettings>({
    freeSocksOffer: false,
    shoeCleanerAddon: false,
    customAddons: [],
  });
  const [selectedAddonKeys, setSelectedAddonKeys] = useState<string[]>([]);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [customerDetails, setCustomerDetails] = useState({
    name: "",
    contact1: "",
    contact2: "",
    address: "",
    district: "",
    state: "",
    pincode: "",
    landmark: "",
    instagramId: "",
  });
  const [isLoading, setIsLoading] = useState(false);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  // ---- Load cart ----
  useEffect(() => {
    try {
      const cart = JSON.parse(localStorage.getItem("cart") || "[]");
      const valid = Array.isArray(cart)
        ? cart.filter((c) => c && typeof c._id === "string")
        : [];
      setCartItems(valid);
    } catch {
      setCartItems([]);
    }
  }, []);

  // ---- Load site settings ----
  useEffect(() => {
    let active = true;
    client
      .fetch<SiteSettings | null>(SETTINGS_QUERY)
      .then((data) => {
        if (!active) return;
        setSettings({
          freeSocksOffer: !!data?.freeSocksOffer,
          shoeCleanerAddon: !!data?.shoeCleanerAddon,
          customAddons: (data?.customAddons ?? []).filter(
            (a) => a && a._key && a.isActive !== false,
          ),
        });
      })
      .catch(() => {
        if (!active) return;
        setSettings({
          freeSocksOffer: false,
          shoeCleanerAddon: false,
          customAddons: [],
        });
      })
      .finally(() => {
        if (active) setSettingsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);

  // ---- Load Razorpay SDK only on the gateway site ----
  useEffect(() => {
    if (IS_WHATSAPP) return;
    if (document.getElementById("rzp-sdk")) return;
    const s = document.createElement("script");
    s.id = "rzp-sdk";
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.async = true;
    document.body.appendChild(s);
  }, []);

  useEffect(() => {
    if (settingsLoaded && !settings.shoeCleanerAddon && addShoeCleaner) {
      setAddShoeCleaner(false);
    }
  }, [settingsLoaded, settings.shoeCleanerAddon, addShoeCleaner]);

  // Drop selected add-ons that were disabled/removed in Sanity
  useEffect(() => {
    if (!settingsLoaded) return;
    setSelectedAddonKeys((prev) => {
      const live = prev.filter((k) =>
        settings.customAddons.some((a) => a._key === k),
      );
      return live.length === prev.length ? prev : live;
    });
  }, [settingsLoaded, settings.customAddons]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [currentStep]);

  const toggleAddon = (key: string) =>
    setSelectedAddonKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );

  // ---- Pricing (display only; the server re-prices everything) ----
  const mainProduct = cartItems[0];
  const freeProduct = mainProduct?.freeProduct;
  const pair1Extra = Math.max(
    0,
    (mainProduct?.price || BASE_PRICE) - BASE_PRICE,
  );
  const pair2Extra = Math.max(
    0,
    (freeProduct?.price || BASE_PRICE) - BASE_PRICE,
  );
  const subtotal = BASE_PRICE + pair1Extra + pair2Extra;
  const shippingCharge = shippingMethod === "online" ? 0 : COD_CHARGE;
  const cleanerCharge =
    settings.shoeCleanerAddon && addShoeCleaner ? SHOE_CLEANER_PRICE : 0;
  const selectedAddons = settings.customAddons.filter((a) =>
    selectedAddonKeys.includes(a._key),
  );
  const customAddonsTotal = selectedAddons.reduce(
    (sum, a) => sum + (Number(a.price) || 0),
    0,
  );
  const outsideKeralaCharge = customerDetails.state
    ? getOutsideKeralaCharge(customerDetails.state, shippingMethod)
    : 0;
  const totalAmount =
    subtotal +
    shippingCharge +
    cleanerCharge +
    customAddonsTotal +
    outsideKeralaCharge;

  // ---- Validation ----
  const phoneValid = /^[6-9]\d{9}$/.test(customerDetails.contact1.trim());
  const phone2Valid =
    !customerDetails.contact2.trim() ||
    /^[6-9]\d{9}$/.test(customerDetails.contact2.trim());
  const pincodeValid = /^\d{6}$/.test(customerDetails.pincode.trim());
  const missingFields = REQUIRED_FIELDS.filter(
    (field) => !customerDetails[field]?.trim(),
  );
  const isFormValid =
    missingFields.length === 0 && phoneValid && phone2Valid && pincodeValid;

  const getFieldError = (field: string): string | undefined => {
    if (!touched[field]) return undefined;
    const value =
      customerDetails[field as keyof typeof customerDetails]?.trim();
    if (REQUIRED_FIELDS.includes(field as any) && !value)
      return "This field is required";
    if (field === "contact1" && value && !phoneValid)
      return "Enter a valid 10-digit mobile number";
    if (field === "contact2" && value && !phone2Valid)
      return "Enter a valid 10-digit mobile number";
    if (field === "pincode" && value && !pincodeValid)
      return "Enter a valid 6-digit pincode";
    return undefined;
  };

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;
    setCustomerDetails((prev) => ({ ...prev, [name]: value }));
    if (formErrors.length > 0) setFormErrors([]);
  };

  const handleInputBlur = (
    e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>,
  ) => {
    const { name } = e.target;
    setTouched((prev) => ({ ...prev, [name]: true }));
  };

  // Marks every field as touched, shows errors, returns whether the form is OK
  const validateBeforeSubmit = (): boolean => {
    setTouched(
      [...REQUIRED_FIELDS, "contact2"].reduce(
        (acc, f) => ({ ...acc, [f]: true }),
        {} as Record<string, boolean>,
      ),
    );
    if (isFormValid) return true;

    const errors: string[] = [];
    if (missingFields.length > 0)
      errors.push("Please fill all required fields.");
    if (customerDetails.contact1.trim() && !phoneValid)
      errors.push("Enter a valid 10-digit mobile number.");
    if (!phone2Valid) errors.push("Alternative phone number is not valid.");
    if (customerDetails.pincode.trim() && !pincodeValid)
      errors.push("Enter a valid 6-digit pincode.");
    setFormErrors(errors);
    window.scrollTo({ top: 0, behavior: "smooth" });
    return false;
  };

  // ---- Shared request body ----
  // NOTE: adjust `lines` if your priceCart expects a different shape.
  const buildRequestBody = () => {
    const lines = [
      {
        productId: mainProduct._id,
        size: mainProduct.selectedSize,
        isFreeItem: false,
      },
      ...(freeProduct
        ? [
            {
              productId: freeProduct._id,
              size: freeProduct.selectedSize,
              isFreeItem: true,
            },
          ]
        : []),
    ];
    return {
      lines,
      customerDetails,
      shippingMethod,
      addShoeCleaner: settings.shoeCleanerAddon && addShoeCleaner,
      freeSocksOffer: settings.freeSocksOffer,
      customAddonKeys: selectedAddons.map((a) => a._key),
      offerType: "two-pair",
      expectedDeliveryLabel: DELIVERY_LABEL,
    };
  };

  // ---- WhatsApp flow ----
  const handleWhatsAppOrder = async () => {
    if (!validateBeforeSubmit()) return;
    setIsLoading(true);
    try {
      const res = await fetch("/api/checkout/whatsapp-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildRequestBody()),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create order");

      const pairs = [
        `*PAIR 1 :* https://sale.magshoppy.in/p/${mainProduct._id}\nSize: ${mainProduct.selectedSize || "N/A"}`,
        ...(freeProduct
          ? [
              `*PAIR 2 :* https://sale.magshoppy.in/p/${freeProduct._id}\nSize: ${freeProduct.selectedSize || "N/A"}`,
            ]
          : []),
      ].join("\n\n");

      const c = customerDetails;
      const msg = [
        `*ORDER CONFIRMATION – 2 PAIR COMBO*`,
        `Order ID: ${data.humanOrderId}`,
        ``,
        `*CUSTOMER INFORMATION*`,
        `Name: ${c.name}`,
        `Instagram ID: ${c.instagramId || "N/A"}`,
        `Address: ${c.address}`,
        `District: ${c.district}`,
        `State: ${c.state}`,
        `Pincode: ${c.pincode}`,
        `Landmark: ${c.landmark || "N/A"}`,
        `Phone 1: ${c.contact1}`,
        `Alternative Phone 2: ${c.contact2 || "N/A"}`,
        ``,
        `*PRODUCT DETAILS*`,
        ``,
        pairs,
        ``,
        `*PAYMENT SUMMARY*`,
        `- Product Price: ₹${data.subtotal}`,
        cleanerCharge > 0
          ? `- Add-on: Shoe Cleaner (+₹${SHOE_CLEANER_PRICE})`
          : null,
        ...(data.customAddons ?? []).map(
          (a: { title: string; price: number }) =>
            `- Add-on: ${a.title} (+₹${a.price})`,
        ),
        settings.freeSocksOffer ? `- Free Flame Socks included` : null,
        `- Shipping: ${shippingMethod === "online" ? "Prepaid" : "COD"} (₹${data.shippingCharge})`,
        ``,
        `*Total Amount Payable: ₹${data.totalAmount}* ✅`,
      ]
        .filter((l) => l !== null)
        .join("\n");

      localStorage.removeItem("cart");
      // Navigate (not window.open): after an await, popups get blocked on iOS
      window.location.href = `https://wa.me/${site.phone}?text=${encodeURIComponent(msg)}`;
    } catch (e: any) {
      setIsLoading(false);
      setFormErrors([e.message || "Failed to create order. Please try again."]);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  // ---- Razorpay flow ----
  // NOTE: assumes a verify route at /api/checkout/verify and a success page at
  // /order-success/[id]. Change both to match what you already have.
  const handlePayOnline = async () => {
    if (!validateBeforeSubmit()) return;
    setIsLoading(true);
    try {
      const res = await fetch("/api/checkout/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildRequestBody()),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create order");
      if (!window.Razorpay)
        throw new Error(
          "Payment window failed to load. Please refresh and try again.",
        );

      const rzp = new window.Razorpay({
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
        order_id: data.razorpayOrder.id,
        amount: data.razorpayOrder.amount,
        currency: data.razorpayOrder.currency,
        name: "MagShoppy",
        description: `Order ${data.humanOrderId}`,
        prefill: {
          name: customerDetails.name,
          contact: customerDetails.contact1,
        },
        theme: { color: "#000000" },
        modal: { ondismiss: () => setIsLoading(false) },
        handler: async (response: any) => {
          try {
            const v = await fetch("/api/checkout/verify", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...response, orderId: data.orderId }),
            });
            if (!v.ok) throw new Error("Payment verification failed");
            localStorage.removeItem("cart");
            router.push(`/order-confirmed?order_id=${data.humanOrderId}`);
          } catch (err: any) {
            setIsLoading(false);
            setFormErrors([
              err.message ||
                `Payment received but verification failed. Contact us with order ${data.humanOrderId}.`,
            ]);
          }
        },
      });
      rzp.on("payment.failed", () => {
        setIsLoading(false);
        setFormErrors(["Payment failed. Please try again."]);
      });
      rzp.open();
    } catch (e: any) {
      setIsLoading(false);
      setFormErrors([
        e.message || "Failed to start payment. Please try again.",
      ]);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const handleSubmit = IS_WHATSAPP ? handleWhatsAppOrder : handlePayOnline;

  const ctaLabel = IS_WHATSAPP
    ? `Order via WhatsApp · ₹${totalAmount}`
    : shippingMethod === "online"
      ? `Pay ₹${totalAmount}`
      : "Pay advance & place order";

  // ---- Empty cart ----
  if (!cartItems.length || !mainProduct) {
    return (
      <main className="min-h-screen flex items-center justify-center px-4 bg-background">
        <div className="w-full max-w-sm text-center space-y-4">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-muted flex items-center justify-center">
            <ShoppingBag className="h-6 w-6 text-muted-foreground" />
          </div>
          <div>
            <h2 className="text-lg font-semibold">Cart is empty</h2>
            <p className="text-sm text-muted-foreground mt-1">
              Add some shoes to get started
            </p>
          </div>
          <button
            type="button"
            onClick={() => router.push("/")}
            className="w-full py-3 rounded-xl bg-primary text-primary-foreground text-sm font-medium"
          >
            Continue Shopping
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background pb-28">
      <div className="max-w-md mx-auto px-4 py-5 space-y-5">
        {/* Step progress */}
        <div className="flex items-center gap-2">
          {(["payment", "details"] as CheckoutStep[]).map((step, i) => {
            const labels = ["Payment", "Delivery"];
            const stepIdx = ["payment", "details"].indexOf(currentStep);
            const isDone = stepIdx > i;
            const isActive = currentStep === step;
            return (
              <React.Fragment key={step}>
                <div className="flex items-center gap-2">
                  <div
                    className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold transition-all
                    ${isActive ? "bg-primary text-primary-foreground" : isDone ? "bg-green-500 text-white" : "bg-muted text-muted-foreground"}`}
                  >
                    {isDone ? <CheckCircle2 className="h-3.5 w-3.5" /> : i + 1}
                  </div>
                  <span
                    className={`text-sm font-medium ${isActive ? "text-foreground" : "text-muted-foreground"}`}
                  >
                    {labels[i]}
                  </span>
                </div>
                {i < 1 && (
                  <div
                    className={`flex-1 h-px transition-colors ${isDone ? "bg-green-500" : "bg-border"}`}
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>

        {settings.freeSocksOffer && (
          <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2.5">
            <Zap className="h-4 w-4 shrink-0 text-foreground" />
            <p className="text-xs font-semibold">
              🔥 FREE Flame Socks included with your order!
            </p>
          </div>
        )}

        {formErrors.length > 0 && (
          <Alert variant="destructive">
            <AlertDescription>
              <ul className="list-disc list-inside space-y-0.5 text-sm">
                {formErrors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        {/* STEP 1: Payment */}
        {currentStep === "payment" && (
          <>
            {/* Pair cards */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">
                Your Pairs
              </p>
              <div className="grid grid-cols-2 gap-3">
                {[
                  {
                    product: mainProduct,
                    label: "1st Pair",
                    accent: "ring-blue-500 ring-2",
                  },
                  ...(freeProduct
                    ? [
                        {
                          product: freeProduct,
                          label: "2nd Pair",
                          accent: "ring-green-500 ring-2",
                        },
                      ]
                    : []),
                ].map(({ product, label, accent }, index) => (
                  <div
                    key={index}
                    className={`rounded-2xl overflow-hidden bg-muted/40 border border-border ${accent}`}
                  >
                    <div className="aspect-square relative bg-muted">
                      <Image
                        src={getProductImageUrl(product)}
                        alt={`MagShoppy Sneakers – ${label}`}
                        fill
                        className="object-cover"
                        quality={60}
                      />
                    </div>
                    <div className="p-2.5 space-y-0.5">
                      <p className="text-xs font-medium leading-tight line-clamp-2">
                        Sneaker
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Size {product.selectedSize}
                      </p>
                      <span
                        className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full mt-1
                        ${label === "1st Pair" ? "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300" : "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300"}`}
                      >
                        {label}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Payment method */}
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">
                Payment Method
              </p>
              <div
                className="space-y-2.5"
                role="radiogroup"
                aria-label="Payment method"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={shippingMethod === "online"}
                  onClick={() => setShippingMethod("online")}
                  className={`w-full text-left rounded-2xl border p-4 transition-all
                    ${
                      shippingMethod === "online"
                        ? "border-blue-500 bg-blue-50 dark:bg-blue-950/30"
                        : "border-border bg-card hover:border-muted-foreground/30"
                    }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0
                      ${shippingMethod === "online" ? "border-blue-500" : "border-muted-foreground"}`}
                    >
                      {shippingMethod === "online" && (
                        <div className="w-2 h-2 rounded-full bg-blue-500" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">
                          Online Payment
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300">
                          Free shipping
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        Save ₹{COD_CHARGE} · Fast delivery in {DELIVERY_LABEL}
                      </p>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  role="radio"
                  aria-checked={shippingMethod === "cod"}
                  onClick={() => setShippingMethod("cod")}
                  className={`w-full text-left rounded-2xl border p-4 transition-all
                    ${
                      shippingMethod === "cod"
                        ? "border-orange-400 bg-orange-50 dark:bg-orange-950/30"
                        : "border-border bg-card hover:border-muted-foreground/30"
                    }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0
                      ${shippingMethod === "cod" ? "border-orange-400" : "border-muted-foreground"}`}
                    >
                      {shippingMethod === "cod" && (
                        <div className="w-2 h-2 rounded-full bg-orange-400" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold">
                          Cash on Delivery
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300">
                          +₹{COD_CHARGE}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        {IS_WHATSAPP
                          ? "Pay when your order arrives"
                          : "Pay a small advance now, the rest on delivery"}
                      </p>
                    </div>
                  </div>
                </button>
              </div>
            </div>

            {/* Shoe Cleaner Add-on */}
            {settings.shoeCleanerAddon && (
              <div
                onClick={() => setAddShoeCleaner((v) => !v)}
                className={`relative cursor-pointer rounded-2xl p-[2px] transition-all ${
                  addShoeCleaner
                    ? "bg-gradient-to-r from-purple-600 via-blue-600 to-cyan-500"
                    : "bg-gradient-to-r from-purple-400 via-blue-400 to-cyan-400 animate-pulse"
                }`}
              >
                <div className="absolute -top-2.5 left-4 z-10 flex items-center gap-1 rounded-full bg-yellow-400 px-2.5 py-0.5 shadow-md">
                  <Star className="h-3 w-3 text-yellow-900 fill-yellow-900" />
                  <span className="text-[10px] font-extrabold text-yellow-900 tracking-wide">
                    LIMITED OFFER
                  </span>
                </div>

                <div
                  className={`flex items-start gap-3 rounded-[14px] p-4 pt-5 ${addShoeCleaner ? "bg-blue-50 dark:bg-blue-950/30" : "bg-card"}`}
                >
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${addShoeCleaner ? "bg-blue-600" : "bg-gradient-to-br from-purple-600 to-cyan-500"}`}
                  >
                    <SprayCan className="h-5 w-5 text-white" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-sm font-bold">
                        Add Premium Shoe Cleaner
                      </span>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs text-muted-foreground line-through">
                          ₹199
                        </span>
                        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-gradient-to-r from-purple-600 to-cyan-500 text-white">
                          ₹{SHOE_CLEANER_PRICE} only
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      Keep both pairs looking fresh · Most customers add this 🔥
                    </p>
                    <div className="flex items-center gap-2 mt-2">
                      {/* Wrapper handles the toggle; the checkbox is display-only
                          (fixes the double-toggle bug) */}
                      <input
                        type="checkbox"
                        checked={addShoeCleaner}
                        readOnly
                        aria-label="Add Premium Shoe Cleaner"
                        className="h-4 w-4 accent-blue-600 pointer-events-none"
                      />
                      <span
                        className={`text-xs font-semibold ${addShoeCleaner ? "text-blue-600" : "text-muted-foreground"}`}
                      >
                        {addShoeCleaner
                          ? "✓ Added to your order"
                          : "Tap to add"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Custom add-ons (from Sanity settings) */}
            {settings.customAddons.length > 0 && (
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">
                  Add-ons
                </p>
                <div className="space-y-2.5">
                  {settings.customAddons.map((addon) => {
                    const on = selectedAddonKeys.includes(addon._key);
                    return (
                      <button
                        key={addon._key}
                        type="button"
                        role="checkbox"
                        aria-checked={on}
                        onClick={() => toggleAddon(addon._key)}
                        className={`w-full text-left rounded-2xl border p-3 transition-all flex items-center gap-3
                          ${
                            on
                              ? "border-blue-500 bg-blue-50 dark:bg-blue-950/30"
                              : "border-border bg-card hover:border-muted-foreground/30"
                          }`}
                      >
                        {addon.imageUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={addon.imageUrl}
                            alt=""
                            className="h-14 w-14 rounded-xl object-cover border border-border shrink-0"
                          />
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold truncate">
                              {addon.title}
                            </span>
                            <span className="text-xs font-bold whitespace-nowrap">
                              +₹{addon.price}
                            </span>
                          </div>
                          {addon.description && (
                            <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                              {addon.description}
                            </p>
                          )}
                          <span
                            className={`text-xs font-semibold ${on ? "text-blue-600" : "text-muted-foreground"}`}
                          >
                            {on ? "✓ Added to your order" : "Tap to add"}
                          </span>
                        </div>
                        <div
                          className={`h-5 w-5 rounded-md border-2 flex items-center justify-center shrink-0
                            ${on ? "bg-blue-600 border-blue-600" : "border-muted-foreground"}`}
                        >
                          {on && <Check className="h-3.5 w-3.5 text-white" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Order summary */}
            <div className="rounded-2xl border border-border bg-card p-4 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground mb-3">
                Order Summary
              </p>
              <div className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Base (2 pairs)</span>
                  <span>₹{BASE_PRICE}</span>
                </div>
                {pair1Extra > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground pl-3">
                      ↳ Pair 1 extra
                    </span>
                    <span>+₹{pair1Extra}</span>
                  </div>
                )}
                {pair2Extra > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground pl-3">
                      ↳ Pair 2 extra
                    </span>
                    <span>+₹{pair2Extra}</span>
                  </div>
                )}
                {cleanerCharge > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground flex items-center gap-1">
                      <SprayCan className="h-3.5 w-3.5" /> Shoe Cleaner
                    </span>
                    <span>+₹{SHOE_CLEANER_PRICE}</span>
                  </div>
                )}
                {selectedAddons.map((a) => (
                  <div key={a._key} className="flex justify-between">
                    <span className="text-muted-foreground">{a.title}</span>
                    <span>+₹{a.price}</span>
                  </div>
                ))}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Shipping</span>
                  {shippingMethod === "online" ? (
                    <span className="text-green-600 font-semibold text-xs">
                      FREE
                    </span>
                  ) : (
                    <span>₹{COD_CHARGE}</span>
                  )}
                </div>
                <div className="flex justify-between font-semibold text-base pt-2 border-t border-border">
                  <span>Total</span>
                  <span>₹{totalAmount}</span>
                </div>
              </div>
              {shippingMethod === "online" && (
                <p className="text-xs text-green-600 font-medium pt-1">
                  You're saving ₹{COD_CHARGE} with online payment 🎉
                </p>
              )}
            </div>

            <div className="text-xs text-muted-foreground text-center">
              By continuing, you agree to our{" "}
              <Link
                href="/terms"
                className="underline underline-offset-2 text-foreground"
              >
                Terms &amp; Conditions
              </Link>
            </div>

            <button
              type="button"
              onClick={() => setCurrentStep("details")}
              className="w-full py-3.5 rounded-2xl bg-primary text-primary-foreground font-semibold text-sm flex items-center justify-center gap-2"
            >
              Continue to Delivery <ArrowRight className="h-4 w-4" />
            </button>
          </>
        )}

        {/* STEP 2: Details */}
        {currentStep === "details" && (
          <>
            <button
              type="button"
              onClick={() => setCurrentStep("payment")}
              className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
              <ArrowLeft className="h-4 w-4" /> Back to payment
            </button>

            <div className="rounded-2xl border border-border bg-card p-4">
              <CustomerDetailsForm
                customerDetails={customerDetails}
                handleInputChange={handleInputChange}
                handleInputBlur={handleInputBlur}
                getFieldError={getFieldError}
              />
            </div>

            {/* Compact summary */}
            <div className="rounded-2xl border border-border bg-card p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground">
                  {shippingMethod === "online"
                    ? "Online Payment · Free shipping"
                    : `Cash on Delivery · +₹${COD_CHARGE}`}
                  {cleanerCharge > 0 ? " · + Shoe Cleaner" : ""}
                  {selectedAddons.length > 0
                    ? ` · + ${selectedAddons.length} add-on${selectedAddons.length > 1 ? "s" : ""}`
                    : ""}
                  {outsideKeralaCharge > 0
                    ? ` · +₹${outsideKeralaCharge} outside Kerala`
                    : ""}
                </p>
                <p className="text-lg font-bold">₹{totalAmount}</p>
              </div>
              <div className="flex gap-1.5">
                {[mainProduct, freeProduct].filter(Boolean).map((p, i) => (
                  <div
                    key={i}
                    className="w-10 h-10 rounded-lg overflow-hidden bg-muted border border-border"
                  >
                    <Image
                      src={getProductImageUrl(p)}
                      alt=""
                      width={40}
                      height={40}
                      className="object-cover w-full h-full"
                    />
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Fixed CTA for details step */}
      {currentStep === "details" && (
        <div className="fixed bottom-0 inset-x-0 bg-background/95 backdrop-blur-sm border-t border-border p-4">
          <div className="max-w-md mx-auto space-y-2">
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isLoading}
              className={`w-full py-3.5 rounded-2xl text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity ${
                IS_WHATSAPP
                  ? "bg-[#25D366]"
                  : "bg-primary text-primary-foreground"
              }`}
            >
              {isLoading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {IS_WHATSAPP ? "Preparing order..." : "Processing..."}
                </>
              ) : (
                ctaLabel
              )}
            </button>
            <p className="text-xs text-center text-muted-foreground">
              {IS_WHATSAPP
                ? "You'll be redirected to WhatsApp to confirm"
                : "Secure payment powered by Razorpay"}
            </p>
          </div>
        </div>
      )}
    </main>
  );
}
