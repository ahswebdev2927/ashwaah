import type { Metadata } from "next";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { products } from "@/db/schema";
import { getFirstProductImageUrl, parseProductId } from "@/utils/product";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  try {
    const { id } = await params;
    const productId = parseProductId(id);

    if (!productId) {
      return { title: "Product | Ashwaah" };
    }

    const rows = await db
      .select({
        name: products.name,
        description: products.description,
        images: products.images,
        colors: products.colors,
      })
      .from(products)
      .where(eq(products.id, productId))
      .limit(1);

    const product = rows[0];
    if (!product) {
      return { title: "Product Not Found | Ashwaah" };
    }

    const title = `${product.name} | Ashwaah`;
    const description =
      product.description?.trim() || "Explore custom fit apparel from Ashwaah.";
    const imageUrl = getFirstProductImageUrl(product.images, product.colors);

    return {
      title,
      description,
      openGraph: {
        title,
        description,
        images: imageUrl ? [{ url: imageUrl, alt: product.name }] : [],
      },
      twitter: {
        card: "summary_large_image",
        title,
        description,
        images: imageUrl ? [imageUrl] : [],
      },
    };
  } catch (error) {
    console.error("Failed to generate product metadata:", error);
    return { title: "Ashwaah - Custom Fit Apparel" };
  }
}

export default function ProductLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
