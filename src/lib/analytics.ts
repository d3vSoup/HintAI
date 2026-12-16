/**
 * HintAI is fully local: analytics are disabled and nothing is sent anywhere.
 * These no-op functions keep existing call sites compiling.
 */
export const ANALYTICS_EVENTS = {
  APP_STARTED: "app_started",
  GET_LICENSE: "get_license",
} as const;

export const captureEvent = async (
  _eventName: string,
  _properties?: Record<string, any>
) => {};

export const trackAppStart = async (_appVersion: string, _instanceId: string) => {};
