export async function checkCredential(
  url: string,
  provider: string,
  credential: "key" | "token",
  headers: HeadersInit,
  transport: typeof fetch,
) {
  const response = await transport(url, {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!response)
    throw new Error(`Falcon could not reach ${provider}. Try again.`);

  void response.body?.cancel().catch(() => {});
  if (response.ok) return;
  if (response.status === 401 || response.status === 403)
    throw new Error(
      `${provider} rejected the ${credential}. Check its permissions.`,
    );
  if (response.status === 429)
    throw new Error(`${provider} is limiting requests. Try again shortly.`);
  throw new Error(`${provider} could not confirm the ${credential}. Try again.`);
}
