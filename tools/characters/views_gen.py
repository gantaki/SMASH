#!/usr/bin/env python3
"""Draw one view of a champion's four-view model reference for Tripo (docs/MODELS.md §1).

usage: views_gen.py <out.png> <prompt.txt> <ref1.png> [ref2.png ...]

Sends the prompt and the references to OpenAI's /v1/images/edits (gpt-image-2.6-sunburst, quality high,
1024x1536). The cloud session's proxy injects the key; the bearer here is a placeholder. The front view takes the
champion's portrait (flattened on white) and an existing front view as the style guide; the other three take the
new front view and the portrait.
"""
import base64, json, subprocess, sys

out, prompt_file, *refs = sys.argv[1:]
prompt = open(prompt_file).read()
cmd = ["curl", "-sS", "--max-time", "600", "https://api.openai.com/v1/images/edits",
       "-H", "Authorization: Bearer sk-placeholder",
       "--form-string", "model=gpt-image-2.6-sunburst",
       "--form-string", "quality=high",
       "--form-string", "size=1024x1536",
       "--form-string", "n=1",
       "--form-string", f"prompt={prompt}"]
for r in refs:
    cmd += ["-F", f"image[]=@{r}"]
for attempt in range(3):
    res = subprocess.run(cmd, capture_output=True, text=True)
    try:
        b = json.loads(res.stdout)["data"][0]["b64_json"]
    except Exception:
        print("failed", attempt, res.stdout[:500], res.stderr[:300], file=sys.stderr)
        continue
    open(out, "wb").write(base64.b64decode(b))
    print("ok", out)
    sys.exit(0)
sys.exit(1)
