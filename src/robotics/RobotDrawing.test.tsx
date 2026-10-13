import { expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { RobotDrawing } from "./RobotDrawing";
it("renders actual posed portable faces in each visual style", () => {
  for (const style of ["realistic", "cad", "stylized"] as const) {
    const neutral = renderToStaticMarkup(
      <RobotDrawing asset="humanoid" color="#2374aa" style={style} />,
    );
    const posed = renderToStaticMarkup(
      <RobotDrawing
        asset="humanoid"
        color="#2374aa"
        style={style}
        articulation={{ version: 1, values: { "left-shoulder.roll": -90 } }}
      />,
    );
    expect(posed).not.toEqual(neutral);
    expect(posed).toContain('data-robot-part-id="left-hand"');
    expect(posed).toContain("<polygon");
    expect(posed).not.toContain("<image");
    expect(posed).not.toContain("NaN");
    expect(
      renderToStaticMarkup(
        <RobotDrawing asset="humanoid" color="#2374aa" style={style} />,
      ),
    ).toEqual(neutral);
  }
});
