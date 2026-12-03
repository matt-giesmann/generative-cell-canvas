import type { ShapeCtx2D } from "../index";

// A recording fake: every call is logged in order.
export class FakeCtx implements ShapeCtx2D {
  log: { op: string; args: number[]; style?: unknown; lineWidth?: number }[] = [];
  lineWidth = 1;
  lineJoin = "miter";
  miterLimit = 10;
  private f = "";
  private s = "";
  get fillStyle(): unknown { return this.f; }
  set fillStyle(v: string) { this.f = v; }
  get strokeStyle(): unknown { return this.s; }
  set strokeStyle(v: string) { this.s = v; }
  private rec(op: string, args: number[] = [], extra: object = {}) { this.log.push({ op, args, ...extra }); }
  fillRect(x: number, y: number, w: number, h: number) { this.rec("fillRect", [x, y, w, h], { style: this.f }); }
  save() { this.rec("save"); }
  restore() { this.rec("restore"); }
  translate(x: number, y: number) { this.rec("translate", [x, y]); }
  rotate(a: number) { this.rec("rotate", [a]); }
  beginPath() { this.rec("beginPath"); }
  moveTo(x: number, y: number) { this.rec("moveTo", [x, y]); }
  lineTo(x: number, y: number) { this.rec("lineTo", [x, y]); }
  closePath() { this.rec("closePath"); }
  arc(x: number, y: number, r: number, a: number, b: number) { this.rec("arc", [x, y, r, a, b]); }
  fill() { this.rec("fill", [], { style: this.f }); }
  stroke() { this.rec("stroke", [], { style: this.s, lineWidth: this.lineWidth }); }
}
