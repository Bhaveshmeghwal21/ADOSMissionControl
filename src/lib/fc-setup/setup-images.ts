/**
 * @module fc-setup/setup-images
 * @description Mission Control's setup pictures: the cockpit spec's
 * `setup-images/<key>.svg`, imported one by one so Next bundles each. The
 * shared `strings.ts` (a byte copy of the agent's, gated by
 * `scripts/check-cockpit-spec.sh`) locates pictures through this module, the
 * per-surface half it imports. A test checks that {@link SETUP_IMAGES} lists
 * every picture the spec ships.
 * @license GPL-3.0-only
 */

import accelBack from "@/lib/cockpit-spec/setup-images/accel_back.svg";
import accelLeft from "@/lib/cockpit-spec/setup-images/accel_left.svg";
import accelLevel from "@/lib/cockpit-spec/setup-images/accel_level.svg";
import accelNoseDown from "@/lib/cockpit-spec/setup-images/accel_nose_down.svg";
import accelNoseUp from "@/lib/cockpit-spec/setup-images/accel_nose_up.svg";
import accelRight from "@/lib/cockpit-spec/setup-images/accel_right.svg";
import airspeedCover from "@/lib/cockpit-spec/setup-images/airspeed_cover.svg";
import compassRotate from "@/lib/cockpit-spec/setup-images/compass_rotate.svg";
import levelPlane from "@/lib/cockpit-spec/setup-images/level_plane.svg";
import motorOrderHexaPlus from "@/lib/cockpit-spec/setup-images/motor_order_hexa_plus.svg";
import motorOrderHexaX from "@/lib/cockpit-spec/setup-images/motor_order_hexa_x.svg";
import motorOrderOctaPlus from "@/lib/cockpit-spec/setup-images/motor_order_octa_plus.svg";
import motorOrderOctaX from "@/lib/cockpit-spec/setup-images/motor_order_octa_x.svg";
import motorOrderQuadH from "@/lib/cockpit-spec/setup-images/motor_order_quad_h.svg";
import motorOrderQuadPlus from "@/lib/cockpit-spec/setup-images/motor_order_quad_plus.svg";
import motorOrderQuadX from "@/lib/cockpit-spec/setup-images/motor_order_quad_x.svg";
import surfacesElevon from "@/lib/cockpit-spec/setup-images/surfaces_elevon.svg";
import surfacesNormal from "@/lib/cockpit-spec/setup-images/surfaces_normal.svg";
import surfacesVtail from "@/lib/cockpit-spec/setup-images/surfaces_vtail.svg";
import vtolTransition from "@/lib/cockpit-spec/setup-images/vtol_transition.svg";

/** A bundled image import: a URL string (Vite) or `{src}` (Next). */
type ImageImport = string | { src: string };

/** Every spec setup picture, by file stem. */
export const SETUP_IMAGES: Readonly<Record<string, ImageImport>> = {
  accel_back: accelBack,
  accel_left: accelLeft,
  accel_level: accelLevel,
  accel_nose_down: accelNoseDown,
  accel_nose_up: accelNoseUp,
  accel_right: accelRight,
  airspeed_cover: airspeedCover,
  compass_rotate: compassRotate,
  level_plane: levelPlane,
  motor_order_hexa_plus: motorOrderHexaPlus,
  motor_order_hexa_x: motorOrderHexaX,
  motor_order_octa_plus: motorOrderOctaPlus,
  motor_order_octa_x: motorOrderOctaX,
  motor_order_quad_h: motorOrderQuadH,
  motor_order_quad_plus: motorOrderQuadPlus,
  motor_order_quad_x: motorOrderQuadX,
  surfaces_elevon: surfacesElevon,
  surfaces_normal: surfacesNormal,
  surfaces_vtail: surfacesVtail,
  vtol_transition: vtolTransition,
};

/** The fill for the motor under test (the warning token). */
export const MOTOR_MARK_COLOUR = "var(--color-status-warning, #f5a524)";

/** The bundled URL of `setup-images/<key>.svg`, or null when the spec has none. */
export function imageUrlFor(key: string): string | null {
  const img = SETUP_IMAGES[key];
  if (!img) return null;
  return typeof img === "string" ? img : img.src;
}
