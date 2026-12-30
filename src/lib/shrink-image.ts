export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

// Reduz no navegador: um item pode ter dezenas de fotos no mesmo envio. Fundo branco por causa do PNG transparente.
// HEIC fora do Safari não abre aqui: vai o arquivo original e a API converte.
export async function shrinkImage(file: File, max = 1200): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (blob) return new File([blob], "foto.jpg", { type: "image/jpeg" });
  } catch {}
  if (!/\.(heic|heif)$/i.test(file.name)) throw new Error("Não foi possível abrir a foto. Use JPG, PNG ou HEIC.");
  if (file.size > MAX_IMAGE_BYTES) throw new Error("A foto deve ter no máximo 10 MB.");
  return file;
}
