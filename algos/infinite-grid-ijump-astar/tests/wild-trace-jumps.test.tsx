import { getSimpleRouteJson } from "solver-utils"
import { test, expect } from "bun:test"
import { Circuit } from "@tscircuit/core"
import type { AnyCircuitElement as AnySoupElement } from "circuit-json"
import { getDebugSvg } from "../fixtures/get-debug-svg"
import { IJumpAutorouter } from "../../v2"

const OneByOnePad = (props: { name: string; pcbX?: number; pcbY?: number }) => (
  <chip name={props.name} pcbX={props.pcbX} pcbY={props.pcbY}>
    <footprint>
      <smtpad
        pcbX={0}
        pcbY={0}
        shape="rect"
        width="1mm"
        height="1mm"
        portHints={["pin1"]}
      />
    </footprint>
  </chip>
)

/**
 * Simplified reproduction for "wild trace jumps" in ijump autorouter.
 *
 * When the autorouter hits an obstacle and the forward direction is filtered
 * out (because node.parent?.obstacleHit is true), the lateral directions can
 * travel very far (up to wallDistance), causing wild jumps.
 *
 * Setup: Two pads separated by a tall wall of obstacles. The autorouter
 * should navigate around with minimal lateral travel, not jump wildly.
 */
test("ijump: wild trace jumps reproduction", () => {
  const circuit = new Circuit()

  circuit.add(
    <board width="20mm" height="20mm" routingDisabled>
      <OneByOnePad name="U1" pcbX={-5} pcbY={0} />
      <OneByOnePad name="U2" pcbX={5} pcbY={0} />
      {/* Wall of obstacles forcing lateral detour */}
      <OneByOnePad name="U_obs" pcbX={0} pcbY={0} />
      <OneByOnePad name="U_obs2" pcbX={0} pcbY={2} />
      <OneByOnePad name="U_obs3" pcbX={0} pcbY={-2} />
      <trace from=".U1 > .pin1" to=".U2 > .pin1" />
    </board>,
  )

  const inputCircuitJson = circuit.getCircuitJson()

  const input = getSimpleRouteJson(inputCircuitJson)

  const autorouter = new IJumpAutorouter({
    input,
    debug: true,
  })

  const solution = autorouter.solveAndMapToTraces()

  expect(solution).toHaveLength(1)

  // Check that no route segment is excessively long (wild jump)
  if (solution.length > 0) {
    const trace = solution[0] as any
    const route = trace.route
    for (let i = 1; i < route.length; i++) {
      const dx = Math.abs(route[i].x - route[i - 1].x)
      const dy = Math.abs(route[i].y - route[i - 1].y)
      const segLen = Math.sqrt(dx * dx + dy * dy)
      // No segment should be longer than 6 units in this setup
      expect(segLen).toBeLessThan(6)
    }
  }

  expect(
    getDebugSvg({ inputCircuitJson, autorouter, solution }),
  ).toMatchSvgSnapshot(import.meta.path)
})
