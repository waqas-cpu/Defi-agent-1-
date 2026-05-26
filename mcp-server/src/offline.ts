export function layerOfflineResponse(
  layer: string,
  endpoint: string,
  startHint: string,
  reason: string
) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(
          { status: "offline", layer, reason, endpoint, hint: startHint },
          null,
          2
        ),
      },
    ],
  };
}
