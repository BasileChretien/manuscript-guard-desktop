"""Python runs this as it starts. It leads the engine's built-in Ollama to the stand-in of a test
(`tests/support/ollama.ts`): the address is the engine's own, and no setting can change it."""

import os
from dataclasses import replace

from manuscript_guard.panel.providers import PRESETS

PRESETS["ollama"] = replace(PRESETS["ollama"], base_url=os.environ["STAND_IN_OLLAMA"])
