import Image from "next/image";

// Original ember-style background: stacked radial gradients over a plum base.
// Plain gradients only (no blur filters), so it stays cheap to paint.
const EMBER_BG = [
  "radial-gradient(70% 100% at 0% 100%, rgba(249,115,22,0.55) 0%, rgba(249,115,22,0) 65%)",
  "radial-gradient(50% 80% at 100% 0%, rgba(236,72,153,0.35) 0%, rgba(236,72,153,0) 70%)",
  "radial-gradient(40% 60% at 60% 110%, rgba(250,204,21,0.30) 0%, rgba(250,204,21,0) 70%)",
  "linear-gradient(135deg, #2e1065 0%, #4a0d3a 55%, #7c1d1d 100%)",
].join(", ");

export function FreeSocksPromo() {
  return (
    <div className="mx-auto w-full md:max-w-[420px]">
      <div
        style={{ background: EMBER_BG }}
        className="relative isolate overflow-hidden rounded-[28px] p-4 text-white [contain:paint]"
      >
        {/* Flowing lines, hand-drawn SVG */}
        <svg
          aria-hidden
          viewBox="0 0 400 160"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 -z-10 h-full w-full"
          fill="none"
          stroke="white"
          strokeWidth="1"
        >
          <path d="M-10 120 C 80 60, 160 160, 250 90 S 380 40, 420 70" opacity="0.14" />
          <path d="M-10 140 C 90 90, 170 175, 260 115 S 390 70, 420 95" opacity="0.10" />
          <path d="M-10 160 C 100 120, 180 190, 270 140 S 400 100, 420 120" opacity="0.06" />
        </svg>

        <div className="flex items-center gap-4">
          {/* Arch-shaped image frame */}
          <div className="relative shrink-0">
            <div className="h-28 w-24 overflow-hidden rounded-t-full rounded-b-2xl bg-black/20 ring-1 ring-white/20">
              <Image
                src="/flame.avif"
                alt="Flame socks"
                width={96}
                height={112}
                className="h-full w-full object-cover"
              />
            </div>
            {/* <span
              aria-hidden
              className="absolute -bottom-2 -right-2 grid size-8 place-items-center rounded-full bg-yellow-300 text-rose-700 shadow-md"
            >
              <svg viewBox="0 0 24 24" className="size-[18px]" fill="currentColor">
                <path d="M12 2c.9 3.4 5 5.4 5 10a5 5 0 0 1-10 0c0-2 .9-3.2 2-4.3.2 1.3.8 2.1 1.7 2.5C10.2 7.6 10.7 4.6 12 2Z" />
              </svg>
            </span> */}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-[26px] font-extrabold leading-[1.05] tracking-tight">
               Flame socks,
              <br />
              <span className="text-yellow-200">Free with every purchase!</span>
            </p>
            <p className="mt-2 text-sm leading-snug text-white/75">
              A free pair is added to every order.
            </p>
            <span className="mt-3 inline-block rounded-md border border-dashed border-white/50 px-2.5 py-1 text-xs font-semibold text-white">
              Free gift
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}