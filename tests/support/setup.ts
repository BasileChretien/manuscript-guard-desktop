import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(cleanup);

// The tests' browser draws nothing, and has no view to bring anything into.
Element.prototype.scrollIntoView = () => {};
