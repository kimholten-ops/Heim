import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { articles, getArticle, type ArticleBlock } from "@/content/articles";
import ArticleCTA from "@/components/ArticleCTA";
import Ramme from "@/components/Ramme";

const BASE_URL = "https://heim-virid.vercel.app";

export function generateStaticParams() {
  return articles.map((a) => ({ slug: a.slug }));
}

export async function generateMetadata(
  { params }: { params: Promise<{ slug: string }> }
): Promise<Metadata> {
  const { slug } = await params;
  const article = getArticle(slug);
  if (!article) return {};

  return {
    title: article.title,
    description: article.description,
    alternates: { canonical: `${BASE_URL}/artikler/${article.slug}` },
    openGraph: {
      title: article.title,
      description: article.description,
      url: `${BASE_URL}/artikler/${article.slug}`,
      type: "article",
      publishedTime: article.date,
      images: [{ url: "/heim-512.png", width: 512, height: 512, alt: "Heim" }],
    },
    twitter: {
      card: "summary",
      title: article.title,
      description: article.description,
      images: ["/heim-512.png"],
    },
  };
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("nb-NO", { day: "numeric", month: "long", year: "numeric" });
}

function Block({ block }: { block: ArticleBlock }) {
  switch (block.type) {
    case "h2": return <h2 className="mb-2 mt-9 text-[24px] font-bold leading-tight tracking-[-0.01em]">{block.text}</h2>;
    case "h3": return <h3 className="mb-1.5 mt-6 text-[19px] font-bold">{block.text}</h3>;
    case "ul": return <ul className="mb-4 list-disc space-y-1.5 pl-5 text-[17px] leading-relaxed">{block.items.map((item, i) => <li key={i}>{item}</li>)}</ul>;
    case "cta": return <ArticleCTA />;
    default: return <p className="mb-4 text-[17px] leading-[1.6]">{block.text}</p>;
  }
}

export default async function ArticlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const article = getArticle(slug);
  if (!article) notFound();

  const related = articles.filter((a) => a.slug !== article.slug).slice(0, 2);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.description,
    datePublished: article.date,
    dateModified: article.date,
    inLanguage: "nb-NO",
    author: { "@type": "Organization", name: "Heim" },
    publisher: {
      "@type": "Organization",
      name: "Heim",
      logo: { "@type": "ImageObject", url: `${BASE_URL}/heim-512.png` },
    },
    mainEntityOfPage: { "@type": "WebPage", "@id": `${BASE_URL}/artikler/${article.slug}` },
  };

  return (
    <Ramme>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <main className="mx-auto max-w-[680px] px-5 pt-6">
        <Link href="/artikler" className="inline-flex min-h-[44px] items-center font-semibold underline underline-offset-4">Alle artikler</Link>
        <h1 className="mt-3 text-[36px] font-bold leading-[1.08] tracking-[-0.02em]">{article.title}</h1>
        <p className="mt-3 text-blekk-2">{fmtDate(article.date)}</p>
        <article className="mt-7">{article.body.map((block, i) => <Block key={i} block={block} />)}</article>
        {related.length > 0 && (
          <div className="mt-12 border-t-2 border-strek pt-5">
            <h2 className="text-[21px] font-bold">Les også</h2>
            {related.map((a) => <Link key={a.slug} href={`/artikler/${a.slug}`} className="mt-2 block text-[17px] font-semibold underline underline-offset-4">{a.title}</Link>)}
          </div>
        )}
      </main>
    </Ramme>
  );
}
