import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { installFakeCanvas } from "./fakeCanvas";

installFakeCanvas();
afterEach(() => cleanup());

