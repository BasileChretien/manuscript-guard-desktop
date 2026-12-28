import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// jsdom draws nothing, so it has nothing to scroll. The built app's tests hold what is in sight.
Element.prototype.scrollIntoView = () => undefined;

afterEach(cleanup);
