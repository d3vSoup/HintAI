// Local free mode: always route through the user's configured API key/provider
export async function shouldUsePluelyAPI(): Promise<boolean> {
  return false;
}
