export function plainText(text: string): string {
  return text.replaceAll(/<[^>]+>/gu, '');
}
