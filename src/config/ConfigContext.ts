import React, { useContext } from "react";

export interface Config {
  "vehicle-positions-graphql-endpoint": string;
  "vehicle-positions-subscriptions-endpoint": string;
  "vehicle-positions-et-client-name": string;
  /** entur/baat-token-proxy's `/token`, for Norge i bilder aerial tiles. */
  "nib-token-endpoint": string;
  /** MET Norway's Nowcast, for the Weather switch. Called from the browser. */
  "weather-nowcast-endpoint": string;
  /**
   * yggdrasil's siri-vm-replay, for `?replay=`: a ws(s) URL, or a path on the
   * page's host such as the dev server's `/replay/subscriptions` proxy. Empty
   * where there is none, and a replay link then shows the live feed.
   */
  "vehicle-replay-subscriptions-endpoint": string;
  /** siri-vm-replay's `/graphql`, for the days it can replay: a URL or a path. */
  "vehicle-replay-graphql-endpoint": string;
}

export const ConfigContext = React.createContext<Config>({
  "vehicle-positions-graphql-endpoint": "",
  "vehicle-positions-subscriptions-endpoint": "",
  "vehicle-positions-et-client-name": "",
  "nib-token-endpoint": "",
  "weather-nowcast-endpoint": "",
  "vehicle-replay-subscriptions-endpoint": "",
  "vehicle-replay-graphql-endpoint": "",
});

export const useConfig = () => {
  return useContext(ConfigContext);
};
