import type { AnimatedIconComponent } from "@/components/Icon";
import { AirVentIcon } from "@/components/icons/air-vent";
import { SnowflakeIcon } from "@/components/icons/snowflake";
import { WashingMachineIcon } from "@/components/icons/washing-machine";
import { WrenchIcon } from "@/components/icons/wrench";

const ICONS: Record<string, AnimatedIconComponent> = { ac: AirVentIcon, refrigerator: SnowflakeIcon, washing_machine: WashingMachineIcon };

/** One icon per appliance type, used on Today's list and the job screen. */
export const applianceIcon = (type: string): AnimatedIconComponent => ICONS[type] ?? WrenchIcon;
