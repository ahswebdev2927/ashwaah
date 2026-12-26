export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

/**
 * Shares a direct link to the product page.
 * Uses the native Web Share API when available, otherwise copies the URL to the clipboard.
 */
export async function shareProduct(options: {
  productId: number | string;
  name: string;
  path?: string;
}): Promise<ShareResult> {
  if (typeof window === "undefined") return "failed";

  const relativePath = options.path || `/product/${options.productId}`;
  const url = `${window.location.origin}${relativePath}`;
  const title = options.name;
  const text = `Check out ${options.name} on Ashwaah`;

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text, url });
      return "shared";
    } catch (err: any) {
      if (err?.name === "AbortError") {
        return "cancelled";
      }
      // Fall back to clipboard copy if native share fails
    }
  }

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      return "copied";
    }
  } catch {
    // Fall back to execCommand for non-HTTPS or restricted contexts
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = url;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok ? "copied" : "failed";
  } catch {
    return "failed";
  }
}
