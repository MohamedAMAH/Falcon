export const gmailApiDisabledMessage =
  "Enable the Gmail API in the Google Cloud project that owns your OAuth client, then try again.";

export const gmailActivity = {
  network: "Falcon could not reach Gmail. It will try again at the next check.",
  reconnect: "Gmail access needs to be renewed. Reconnect in Connections.",
  apiDisabled: "The Gmail API is disabled. Enable it in Google Cloud.",
  credentials:
    "Falcon could not open the saved Gmail credentials. Check Connections.",
  failed: "Falcon could not check Gmail. It will try again at the next check.",
} as const;
