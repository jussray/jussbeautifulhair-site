import { Layout } from "@/components/Layout";
import { BRAND } from "@/lib/catalog";
import { Link } from "wouter";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

const FAQS = [
  {
    q: "How long does shipping take?",
    a: "Processing, delivery, and tracking information are in our shipping policy.",
    link: { href: "/shipping", label: "Shipping policy" },
  },
  {
    q: "Is your hair real human hair?",
    a: "Yes. Our bundles are listed as human hair on their product pages. With proper care they can be washed, styled and reused.",
  },
  {
    q: "Can I dye or bleach the hair?",
    a: "Human hair can usually be colored, but results vary by bundle, and lifting to 613 (platinum blonde) is not guaranteed. Have a licensed colorist do a strand test first. Want blonde already done? Juss Blonde bundles come pre-lightened.",
  },
  {
    q: "What's your return policy?",
    a: "See our return policy for eligibility and how to request a return.",
    link: { href: "/returns", label: "Return policy" },
  },
  {
    q: "Do you offer custom wigs or install services?",
    a: "Custom wigs and installs cannot be booked through this site.",
    link: { href: "/contact", label: "Contact us" },
  },
  {
    q: "Do you offer wholesale pricing?",
    a: "Stylists and salons can email us about wholesale.",
    link: { href: `mailto:${BRAND.email}?subject=Wholesale%20inquiry`, label: "Ask about wholesale" },
  },
  {
    q: "How do I pick the right length?",
    a: "Measure from where the hair will be installed (usually the nape) to where you want it to fall. Most 22\" bundles fall to mid-back on someone 5'5\". When in doubt, size up — you can always cut, you can't add.",
  },
  {
    q: "Can I track my order?",
    a: "Tracking is sent by email after shipping. Contact us if you need help locating it.",
    link: { href: "/contact", label: "Contact us" },
  },
];

export default function FAQ() {
  return (
    <Layout>
      <section className="bg-primary text-primary-foreground">
        <div className="mx-auto max-w-3xl px-6 py-14 text-center">
          <p className="text-xs uppercase tracking-[0.3em] text-gold mb-3">
            Got Questions?
          </p>
          <h1 className="font-display text-4xl sm:text-5xl">FAQ</h1>
        </div>
      </section>

      <div className="mx-auto max-w-2xl px-6 py-12">
        <Accordion type="single" collapsible className="w-full">
          {FAQS.map((item, i) => (
            <AccordionItem key={i} value={`item-${i}`} data-testid={`faq-${i}`}>
              <AccordionTrigger className="text-left font-display text-base text-foreground">
                {item.q}
              </AccordionTrigger>
              <AccordionContent className="text-muted-foreground leading-relaxed">
                {item.a}
                {item.link && (
                  <span className="mt-2 block">
                    {item.link.href.startsWith("mailto:") ? (
                      <a href={item.link.href} className="text-primary underline">{item.link.label}</a>
                    ) : (
                      <Link href={item.link.href} className="text-primary underline">{item.link.label}</Link>
                    )}
                  </span>
                )}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </div>
    </Layout>
  );
}
