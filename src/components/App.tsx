import { useState } from "react";
import { Filter, MapViewOptions } from "../types.ts";
import { useVehiclePositionsData } from "../hooks/useVehiclePositionsData.ts";
import { MapView } from "./MapView.tsx";
import { CssBaseline, ThemeProvider } from "@mui/material";
import { COLOR_SCHEME_STORAGE_KEY, theme } from "./theme.ts";
import { useFilterQueryParams } from "../hooks/useFilterQueryParams.ts";
import { useModeQueryParam } from "../hooks/useModeQueryParam.ts";
import { useViewDimensionQueryParam } from "../hooks/useViewDimensionQueryParam.ts";
import {
  initialRenderQuality,
  useRenderQualityQueryParam,
} from "../hooks/useRenderQualityQueryParam.ts";
import { RenderQuality } from "../domain/renderQuality.ts";
import { ViewDimension } from "../domain/viewDimension.ts";
import { SituationsProvider } from "../situations/SituationsProvider.tsx";
import { replayFromQueryParams } from "../domain/replay.ts";
import { useReplayQueryParam } from "../hooks/useReplayQueryParam.ts";
import {
  AppMode,
  isSituationsFeedEnabled,
  isVehicleFeedEnabled,
} from "../domain/appMode.ts";

function App() {
  const [currentFilter, setCurrentFilter] = useState<Filter | null>(null);
  // `?replay=` is read on load; after that the replay tool sets it, and
  // useReplayQueryParam writes it back, so the link says what is on screen.
  const [replay, setReplay] = useState(() =>
    replayFromQueryParams(new URLSearchParams(window.location.search)),
  );
  const [mode, setMode] = useState<AppMode>("vehicles");
  const [viewDimension, setViewDimension] = useState<ViewDimension>("2d");
  const [quality, setQuality] = useState<RenderQuality>(initialRenderQuality);
  // Base map context shared by both modes, so not a MapViewOptions key: those
  // are single-mode switches and re-open the vehicle subscription.
  const [showTransitNetwork, setShowTransitNetwork] = useState(true);
  const [showAerial, setShowAerial] = useState(false);
  const [mapViewOptions, setMapViewOptions] = useState<MapViewOptions>({
    showVehicleTraces: false,
    showVehicles: true,
    showDelay: false,
    showUpdateFrequency: false,
    showDeadUpdateFrequency: false,
    showVehicleHeatmap: false,
    showOccupancy: false,
    showAffectedStops: true,
    showAffectedLines: true,
  });
  const data = useVehiclePositionsData(
    currentFilter,
    mapViewOptions,
    isVehicleFeedEnabled(mode),
    replay,
  );
  useFilterQueryParams(currentFilter, setCurrentFilter);
  useModeQueryParam(mode, setMode);
  useViewDimensionQueryParam(viewDimension, setViewDimension);
  useRenderQualityQueryParam(quality);
  useReplayQueryParam(replay);

  return (
    // dvh, not vh: on a phone 100vh is the height with the URL bar hidden, so
    // while it shows the page is taller than the screen and scrolls. And
    // positioned, so the detail sheet, which is outside <Map>, is placed
    // against the same box as the chase HUD inside it.
    <div style={{ position: "relative", width: "100vw", height: "100dvh" }}>
      <ThemeProvider
        theme={theme}
        modeStorageKey={COLOR_SCHEME_STORAGE_KEY}
        // Client-only app: read the stored mode on the first render instead
        // of rendering once with no mode and again after mount.
        noSsr
      >
        <CssBaseline enableColorScheme />
        <SituationsProvider
          codespaceId={currentFilter?.codespaceId}
          enabled={isSituationsFeedEnabled(mode)}
        >
          <MapView
            mode={mode}
            setMode={setMode}
            viewDimension={viewDimension}
            setViewDimension={setViewDimension}
            quality={quality}
            setQuality={setQuality}
            showTransitNetwork={showTransitNetwork}
            setShowTransitNetwork={setShowTransitNetwork}
            showAerial={showAerial}
            setShowAerial={setShowAerial}
            data={data}
            setCurrentFilter={setCurrentFilter}
            currentFilter={currentFilter}
            mapViewOptions={mapViewOptions}
            setMapViewOptions={setMapViewOptions}
            replay={replay}
            setReplay={setReplay}
          />
        </SituationsProvider>
      </ThemeProvider>
    </div>
  );
}

export default App;
