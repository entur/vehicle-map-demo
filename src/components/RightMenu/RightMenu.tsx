import { useState } from "react";
import { Box } from "@mui/material";
import { Filter, MapViewOptions, VehicleUpdate } from "../../types.ts";
import { RightMenuButtons } from "./RightMenuButtons.tsx";
import { DrawerContent } from "./DrawerContent.tsx";
import { KioskTool, RightContentType } from "./types.ts";
import { TOOL_LABELS } from "./toolLabels.ts";
import { ModeSwitch } from "../ModeSwitch.tsx";
import { FloatingCard } from "../FloatingCard.tsx";
import { SURFACE_INSET } from "../theme.ts";
import { IntervalRecords } from "../../domain/updateIntervals.ts";
import { AppMode, isWideTool, rightRailTools } from "../../domain/appMode.ts";
import { ViewDimension } from "../../domain/viewDimension.ts";
import { RenderQuality } from "../../domain/renderQuality.ts";
import { Replay } from "../../domain/replay.ts";
import { ReplayPill } from "../ReplayPanel.tsx";
import { useConfig } from "../../config/ConfigContext.ts";

const NO_DATA: VehicleUpdate[] = [];

interface RightMenuProps {
  mode: AppMode;
  setMode: (mode: AppMode) => void;
  setCurrentFilter: (filter: Filter) => void;
  currentFilter: Filter | null | undefined;
  mapViewOptions: MapViewOptions;
  setMapViewOptions: (mapViewOptions: MapViewOptions) => void;
  showTransitNetwork: boolean;
  setShowTransitNetwork: (show: boolean) => void;
  showAerial: boolean;
  setShowAerial: (show: boolean) => void;
  showScheduleGhost: boolean;
  setShowScheduleGhost: (show: boolean) => void;
  showWeather: boolean;
  setShowWeather: (show: boolean) => void;
  viewDimension: ViewDimension;
  quality: RenderQuality;
  setQuality: (quality: RenderQuality) => void;
  data: VehicleUpdate[];
  updateIntervals: IntervalRecords;
  kiosk: KioskTool;
  replay: Replay | null;
  setReplay: (replay: Replay | null) => void;
}

export const RightMenu = ({
  mode,
  setMode,
  currentFilter,
  setCurrentFilter,
  mapViewOptions,
  setMapViewOptions,
  showTransitNetwork,
  setShowTransitNetwork,
  showAerial,
  setShowAerial,
  showScheduleGhost,
  setShowScheduleGhost,
  showWeather,
  setShowWeather,
  viewDimension,
  quality,
  setQuality,
  data,
  updateIntervals,
  kiosk,
  replay,
  setReplay,
}: RightMenuProps) => {
  const [activeContent, setActiveContent] = useState<RightContentType | null>(
    null,
  );
  const [prevMode, setPrevMode] = useState(mode);
  const tools = rightRailTools(
    mode,
    useConfig()["vehicle-replay-subscriptions-endpoint"] !== "",
  );

  // Switching modes can remove the tool whose panel is open — leaving a
  // situations panel on screen in vehicles mode with no button to close it.
  // `layers` and `filtering` exist in both modes, so a tool common to both
  // should stay open across the switch. Adjusted here, during render, rather
  // than in an effect: that avoids both the one-frame flicker of the stale
  // panel before an effect fires and a react-hooks/set-state-in-effect
  // lint error.
  if (mode !== prevMode) {
    setPrevMode(mode);
    if (activeContent !== null && !tools.includes(activeContent)) {
      setActiveContent(null);
    }
  }

  // `data` changes on every vehicle frame and only the statistics panel reads
  // it. Handing the others a constant lets the memoised panel skip the frames.
  const panelData = activeContent === "statistics" ? data : NO_DATA;

  const panelWidth =
    activeContent !== null && isWideTool(activeContent) ? 460 : 300;

  // One flex cluster: the mode pill on top, then the tool panel beside the
  // toolbar. Nothing is positioned by hand, so nothing has to move in step.
  // Pointer events are off on the layout boxes and back on in each card, so
  // the map stays draggable in the gaps.
  return (
    <Box
      sx={{
        position: "absolute",
        top: SURFACE_INSET,
        right: SURFACE_INSET,
        bottom: SURFACE_INSET,
        // Above the left-hand detail cards: on a phone an open tool panel can
        // reach across one, and the panel the user just opened should win.
        zIndex: 3,
        display: "flex",
        flexDirection: "column",
        alignItems: "flex-end",
        gap: 1,
        pointerEvents: "none",
      }}
    >
      <ModeSwitch mode={mode} setMode={setMode} />
      {replay && tools.includes("replay") && (
        <ReplayPill replay={replay} onOpen={() => setActiveContent("replay")} />
      )}
      <Box
        sx={{
          flex: "1 1 auto",
          minHeight: 0,
          display: "flex",
          alignItems: "flex-start",
          gap: 1,
          pointerEvents: "none",
        }}
      >
        {activeContent && (
          <FloatingCard
            role="region"
            aria-label={TOOL_LABELS[activeContent]}
            sx={{
              width: `min(${panelWidth}px, calc(100vw - 96px))`,
              maxHeight: "100%",
              overflowY: "auto",
              padding: 2,
              boxSizing: "border-box",
            }}
          >
            <DrawerContent
              mode={mode}
              activeContent={activeContent}
              currentFilter={currentFilter}
              setCurrentFilter={setCurrentFilter}
              mapViewOptions={mapViewOptions}
              setMapViewOptions={setMapViewOptions}
              showTransitNetwork={showTransitNetwork}
              setShowTransitNetwork={setShowTransitNetwork}
              showAerial={showAerial}
              setShowAerial={setShowAerial}
              showScheduleGhost={showScheduleGhost}
              setShowScheduleGhost={setShowScheduleGhost}
              showWeather={showWeather}
              setShowWeather={setShowWeather}
              viewDimension={viewDimension}
              quality={quality}
              setQuality={setQuality}
              data={panelData}
              updateIntervals={updateIntervals}
              kiosk={kiosk}
              replay={replay}
              setReplay={setReplay}
            />
          </FloatingCard>
        )}
        <RightMenuButtons
          tools={tools}
          activeContent={activeContent}
          setActiveContent={setActiveContent}
        />
      </Box>
    </Box>
  );
};
