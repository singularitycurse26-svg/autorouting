import { getSimpleRouteJson } from "solver-utils"
import { test, expect } from "bun:test"
import { Circuit } from "@tscircuit/core"
import type { AnyCircuitElement as AnySoupElement } from "circuit-json"
import { getDebugSvg } from "../../../infinite-grid-ijump-astar/tests/fixtures/get-debug-svg"
import { MultilayerIjump } from "../../MultilayerIjump"

const OneByOnePad = (props: {
  name: string
  pcbX?: number
  pcbY?: number
  layer: string
}) => (
  <chip name={props.name} pcbX={props.pcbX} pcbY={props.pcbY}>
    <footprint>
      <smtpad
        pcbX={0}
        pcbY={0}
        shape="rect"
        width="1mm"
        height="1mm"
        layer={props.layer as any}
        portHints={["pin1"]}
      />
    </footprint>
  </chip>
)

/**
 * Reproduction for "wild trace jumps" in multilayer ijump.
 *
 * When the autorouter hits an obstacle and the forward direction is filtered
 * out (because node.parent?.obstacleHit is true), the lateral directions can
 * travel very far (up to wallDistance), causing wild jumps away from the goal.
 *
 * Setup: Two pads on the left and right with a tall obstacle between them.
 * The autorouter should go around the obstacle with minimal lateral travel,
 * not make a wild jump up or down.
 */
test("repro3: wild trace jumps - obstacle causes excessive lateral travel", () => {
  const circuit = new Circuit()

  circuit.add(
    <board width="20mm" height="20mm" routingDisabled>
      <OneByOnePad name="U1" pcbX={-5} pcbY={0} layer="top" />
      <OneByOnePad name="U2" pcbX={5} pcbY={0} layer="top" />
      {/* Tall obstacle between the pads that forces lateral detour */}
      <OneByOnePad name="U_obs" pcbX={0} pcbY={0} layer="top" />
      <OneByOnePad name="U_obs2" pcbX={0} pcbY={2} layer="top" />
      <OneByOnePad name="U_obs3" pcbX={0} pcbY={-2} layer="top" />
      <trace from=".U1 > .pin1" to=".U2 > .pin1" />
    </board>,
  )

  const inputCircuitJson = circuit.getCircuitJson()

  const input = getSimpleRouteJson(inputCircuitJson, { layerCount: 2 })

  const autorouter = new MultilayerIjump({
    input,
    debug: true,
  })

  const solution = autorouter.solveAndMapToTraces()

  expect(solution).toHaveLength(1)

  // The route should not have any segment longer than 5 units
  // (wild jumps would produce segments much longer than needed)
  if (solution.length > 0) {
    const trace = solution[0] as any
    const route = trace.route
    for (let i = 1; i < route.length; i++) {
      const dx = Math.abs(route[i].x - route[i - 1].x)
      const dy = Math.abs(route[i].y - route[i - 1].y)
      const segLen = Math.sqrt(dx * dx + dy * dy)
      // A reasonable segment should not exceed 6 units in this setup
      // (the board is 20mm, obstacle cluster is ~5mm tall, pads are 10mm apart)
      expect(segLen).toBeLessThan(6)
    }
  }

  expect(
    getDebugSvg({ inputCircuitJson, autorouter, solution }),
  ).toMatchSvgSnapshot(import.meta.path)
})
