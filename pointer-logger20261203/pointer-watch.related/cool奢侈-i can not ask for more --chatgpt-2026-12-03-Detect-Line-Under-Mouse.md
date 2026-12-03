# Detect Line Under Mouse

> Platform: chatgpt · Model: auto · Updated: 2026-12-03T01:33:03.380Z

## ?? User

User A.T.: 20261203-09:18:03

hi  ,in chrome .js , if there an canonical way to do this ,say if in some multiline textview, the user want to for only some line of the text , when mouse is on it , do something ,then what 's the canonical way in .js  code to determine  "it is that line "  ?

## ?? Assistant

Assistant A.T.: 20261203-09:19:09

Yes. In JavaScript, the canonical approach is to use **mouse event detection + DOM element identification**. However, there are two slightly different situations, and the best approach depends on how your multiline textview is constructed.

## 1. If each line is a separate HTML element (recommended)

For example:

```html
<div id="textview">
    <div class="line">First line of text</div>
    <div class="line">Second line of text</div>
    <div class="line">Third line of text</div>
</div>
```

You can use the `mouseover` event:

```javascript
document.querySelector("#textview").addEventListener("mouseover", (e) => {
    const line = e.target.closest(".line");

    if (line) {
        console.log("Mouse is on:", line.textContent);
    }
});
```

This is probably the simplest and most reliable approach.

**Advantages:**
- Easy to identify the exact line.
- Works regardless of how many lines there are.
- Can retrieve the line's text, index, attributes, etc.
- No need to calculate mouse coordinates.

## 2. If all lines are inside one single textarea

For example:

```html
<textarea id="textview">
First line
Second line
Third line
</textarea>
```

Here, things are different.

A textarea does not expose individual lines as DOM elements.

You need to calculate the character position under the mouse, then determine which line contains that character.

One possible approach is:

```javascript
const textarea = document.querySelector("#textview");

textarea.addEventListener("mousemove", (e) => {
    const pos = document.caretPositionFromPoint(e.clientX, e.clientY);

    if (!pos) return;

    const text = textarea.value;
    const offset = pos.offset;

    const lineNumber = text.slice(0, offset).split("\n").length;

    console.log("Line:", lineNumber);
});
```

However, this is not a fully reliable textarea solution across browsers. A textarea's internal text layout is not exposed as ordinary DOM text nodes, so a more robust implementation needs coordinate-to-character-position calculation using a mirrored element or another approach.

## 3. What if the textview is dynamically generated?

There is another useful technique: **event delegation**.

Instead of attaching an event listener to every individual line, attach just one listener to the parent:

```javascript
document.querySelector("#textview").addEventListener("mousemove", (e) => {
    const line = e.target.closest(".line");

    if (!line) return;

    // Do something with the current line
});
```

This is especially useful when lines are dynamically added or removed.

---

## My recommendation

<badge color="success">Recommended</badge> Use one DOM element per logical line, if you control the textview's HTML.

There is one important distinction I'd like to clarify:

**Is your multiline textview constructed as:**

{@body const [kind,setKind] = DIL.useState("div")}
{@body const [goal,setGoal] = DIL.useState("wrapped")}
<box border radius="lg" padding={3} gap={3}>
  **1. What kind of textview are you working with?**
  <radio-group direction="col" value={kind} onChange={setKind}>
    <radio value="div">A. Multiple nested DIVs / SPANs, each containing a line</radio>
    <radio value="textarea">B. One ordinary TEXTAREA containing multiline text</radio>
    <radio value="pre">C. One PRE or DIV containing a large block of text</radio>
    <radio value="other">D. Something else, such as a Chrome extension floating panel</radio>
  </radio-group>
  <divider color="subtle"/>
  **2. What do you want to do when hovering a line?**
  <radio-group direction="col" value={goal} onChange={setGoal}>
    <radio value="wrapped">Identify which logical line the mouse is over</radio>
    <radio value="highlight">Highlight the entire current line with a bounding box</radio>
    <radio value="text">Extract the exact text of the current line</radio>
    <radio value="action">Trigger a particular action for selected lines only</radio>
  </radio-group>
  <button block onClick={()=>GenUI.issueNewTurn("My textview type is: "+kind+". My intended behavior is: "+goal+". Please show me the canonical JavaScript implementation.")}>Submit</button>
</box>

The distinction matters particularly if you want to implement this in your existing Chrome extension: we can avoid expensive DOM scanning and unnecessary mouse-event processing.

## ?? User

User A.T.: 20261203-09:19:02

what if each line is in a single <span>   ?

## ?? Assistant

Assistant A.T.: 20261203-09:20:10

That's actually an excellent approach. If each line is wrapped in its own `<span>`, JavaScript can identify the exact line very easily.

For example:

```html
<div id="textview">
    <span class="line">First line of text</span>
    <span class="line">Second line of text</span>
    <span class="line">Third line of text</span>
</div>
```

### 1. Canonical JavaScript approach

Use `mouseover` and `closest()`:

```javascript
const textview = document.querySelector("#textview");

textview.addEventListener("mouseover", (e) => {
    const line = e.target.closest("span.line");

    if (!line) return;

    console.log("Mouse is on:", line.textContent);
});
```

### 2. If you want to identify the line number

```javascript
textview.addEventListener("mouseover", (e) => {
    const line = e.target.closest("span.line");

    if (!line) return;

    const lines = [...textview.querySelectorAll("span.line")];
    const lineNumber = lines.indexOf(line) + 1;

    console.log("Line number:", lineNumber);
});
```

### 3. If you want to highlight the current line

```javascript
textview.addEventListener("mouseover", (e) => {
    const line = e.target.closest("span.line");

    if (!line) return;

    textview.querySelectorAll("span.line.highlight")
        .forEach(el => el.classList.remove("highlight"));

    line.classList.add("highlight");
});
```

CSS:

```css
span.line.highlight {
    outline: 1px solid red;
    background: rgba(255, 0, 0, 0.08);
}
```

### 4. One important detail

If your `<span>` contains nested elements:

```html
<span class="line">
    Hello <b>world</b>!
</span>
```

Even when the mouse is over the `<b>` element, `e.target.closest("span.line")` still identifies the correct line.

<badge color="success">Key point</badge> You don't need to calculate mouse coordinates, character positions, or text offsets.

**One `<span>` per logical line + event delegation + `closest()`** is a clean and conventional DOM solution.

One additional recommendation: use `pointerover` instead of `mouseover` if you intend to support mouse, pen, and other pointer devices with a unified event model.

## ?? User

User A.T.: 20261203-09:20:46

is not span, how to say , detect the "\n" in the multiline , and add some invisible elems , and on each invisible elem , do something   ?  is this viable   ?

## ?? Assistant

Assistant A.T.: 20261203-09:21:53

Yes! That's viable, and actually a rather interesting approach. What you're describing is essentially **converting newline boundaries into invisible DOM elements**, so that each line has a physical DOM target that can receive mouse events.

There is one important detail: a newline (`\n`) is a character in a text node, not an HTML element. You cannot attach an event listener directly to it.

But you can transform the text into separate DOM elements.

## 1. Your proposed approach

Suppose the original text is:

```text
First line of text
Second line of text
Third line of text
```

You transform it into:

```html
<div id="textview">
    <span class="line">First line of text</span>
    <span class="line">Second line of text</span>
    <span class="line">Third line of text</span>
</div>
```

Each span represents one logical line.

Then you can attach one mouse listener to the parent:

```javascript
textview.addEventListener("mouseover", e => {
    const line = e.target.closest(".line");

    if (!line) return;

    console.log("Current line:", line.textContent);
});
```

## 2. What if you don't want to change the visual appearance?

You can make the elements transparent in terms of appearance, but still let them occupy the line's normal layout space.

For example:

```css
.line {
    display: block;
    min-height: 1em;
}
```

The spans themselves don't need borders, backgrounds, or other visual decorations.

In fact, they can be ordinary visible text containers rather than additional invisible overlays.

## 3. An alternative: invisible overlay elements

If you want to preserve the original text structure completely, you could:

1. Keep the original multiline text.
2. Detect the vertical position of each rendered line.
3. Create transparent overlay elements positioned over each line.
4. Attach mouse events to those overlays.

For example:

```css
.line-overlay {
    position: absolute;
    background: transparent;
    pointer-events: auto;
}
```

This is viable, but significantly more complicated because you must account for:
- Word wrapping.
- Scrolling.
- Font changes.
- Window resizing.
- Variable line heights.

## 4. My recommendation

<badge color="success">Best approach</badge> If you control the textview, split the text at `\n` and wrap each line in its own element.

| Approach | Complexity | Reliability |
|---|---:|---|
| One span per line | Low | High |
| Transparent overlay per line | High | Medium |
| Calculate mouse Y-coordinate | Medium | Medium |

**One subtle distinction:** if your textview has automatic word wrapping, one logical line can occupy two or more visual rows. A single span still identifies the logical line, which may be exactly what you want.

For your Chrome extension's text inspector, I would lean toward the first approach: preserve the original text content, but render each logical line inside its own wrapper. That gives you a clean way to implement line-specific hover detection, highlighting, and actions without continuously calculating mouse coordinates.

## ?? User

User A.T.: 20261203-09:22:14

![](sediment://file_000000004fec8207846a767399cce65d)

say, for curr ptt-txt node, there is no span, how to achieve ?

## ?? Assistant

Assistant A.T.: 20261203-09:23:21

Ah, now I see what you're working with.

In your screenshot, the selected element is:

```html
<div class="ptt-txt">
    ...multiline text...
</div>
```

And Chrome DevTools shows that its content is a single `(text)` node, rather than multiple `<span>` or `<div>` elements.

**You don't actually need existing spans to achieve line-specific mouse detection.** You have two possible approaches:

1. Dynamically split the text node at `\n` and wrap each logical line in a `<span>`.
2. Keep the original DOM completely untouched and use JavaScript's `Range` API to determine which rendered line is under the mouse.

For your existing `ptt-txt`, I'd consider the second approach first, especially if you don't want to disturb the existing text structure.

## Option A — Automatically create one span per `\n`

Since your `.ptt-txt` appears to contain plain text, this is quite straightforward:

```javascript
function addLineWrappers(pttTxt) {
    const originalText = pttTxt.textContent;
    const lines = originalText.split(/\r\n|\n|\r/);

    const fragment = document.createDocumentFragment();

    lines.forEach((text, i) => {
        const span = document.createElement("span");

        span.className = "ptt-line";
        span.dataset.line = i + 1;
        span.textContent = text;

        fragment.appendChild(span);

        // Preserve the original newline in textContent.
        if (i < lines.length - 1) {
            fragment.appendChild(document.createTextNode("\n"));
        }
    });

    pttTxt.replaceChildren(fragment);
}
```

CSS:

```css
.ptt-txt .ptt-line {
    display: block;
    white-space: pre-wrap;
    min-height: 1em;
}
```

Now your original structure becomes:

```html
<div class="ptt-txt">
    <span class="ptt-line" data-line="1">First line</span>
    <span class="ptt-line" data-line="2">Second line</span>
    <span class="ptt-line" data-line="3">Third line</span>
</div>
```

Notice that even empty lines are represented by spans.

Then:

```javascript
document.addEventListener("pointerover", e => {
    const line = e.target.closest(".ptt-line");

    if (!line) return;

    console.log("Line number:", line.dataset.line);
    console.log("Line text:", line.textContent);
});
```

## Option B — Don't modify the DOM at all

Chrome also provides a useful API:

```javascript
document.caretRangeFromPoint(x, y)
```

For your existing `.ptt-txt`, you can use it to find the text position beneath the mouse.

For example:

```javascript
pttTxt.addEventListener("mousemove", e => {
    const range = document.caretRangeFromPoint(
        e.clientX,
        e.clientY
    );

    if (!range || !pttTxt.contains(range.startContainer))
        return;

    const node = range.startContainer;

    if (node.nodeType !== Node.TEXT_NODE)
        return;

    const offset = range.startOffset;

    const lineNumber = node.textContent
        .slice(0, offset)
        .split(/\r\n|\n|\r/).length;

    console.log("Current logical line:", lineNumber);
});
```

This example assumes the text is in one text node, as shown in your screenshot.

One limitation: this identifies the logical line separated by `\n`, not necessarily the visual row created by automatic word wrapping.

---

## Which would I choose for your AI Chat Explorer?

| Consideration | Option A | Option B |
|---|---|---|
| Modify existing DOM | Yes | No |
| Identify logical line | Easy | Easy |
| Mouse event handling | Easy | Requires coordinate lookup |
| Preserve original DOM | No | Yes |
| Performance | Very good | Requires care |

**My preference would be Option A**, provided `.ptt-txt` is exclusively a plain-text display container and you control its rendering.

One additional consideration for your Explorer: if the text is frequently refreshed, perform the wrapping when you render or update `.ptt-txt`, rather than repeatedly wrapping it on mouse events.

That would give you a very convenient foundation for adding line-specific hover highlighting, bounding boxes, and clickable actions later.

## ?? User

User A.T.: 20261203-09:24:12

**Option A — Automatically create one span per&#x20;**`\n`     ---u mean  this just create some invisible span  ?

## ?? Assistant

Assistant A.T.: 20261203-09:25:18

Not exactly. Option A creates **one `<span>` around each line's actual text**, not empty or invisible spans.

For example, originally:

```html
<div class="ptt-txt"> 
First line
Second line
Third line
</div>
```

After Option A:

```html
<div class="ptt-txt">
    <span class="ptt-line">First line</span>
    <span class="ptt-line">Second line</span>
    <span class="ptt-line">Third line</span>
</div>
```

The spans are visually transparent in the sense that they have:
- No border.
- No background.
- No visible decoration.

But **the text remains visible**, exactly as before.

Their purpose is to give each line its own DOM identity, so JavaScript can recognize which line the mouse is hovering over.

Think of it this way:

<box border radius="lg" padding={3} gap={2}>
  **What the user sees**
  <box background="surface-secondary" padding={2} radius="md" gap={2}>
    First line

    <box background="rgba(50,130,255,0.13)" radius="sm" padding={1}>
      Second line <badge color="info">Mouse hovering</badge>
    </box>
    Third line
  </box>
  **What the DOM contains**
  ```html
  <span>First line</span>
  <span>Second line</span>
  <span>Third line</span>
  ```
</box>

So, yes, the spans are invisible as HTML decorations, but they wrap the actual visible text.

**An important advantage:** you can later add a hover background, outline, or bounding box to the current span without calculating its text coordinates.

For your `.ptt-txt`, this is probably the simplest implementation.

## ?? User

User A.T.: 20261203-09:24:31

write an IIFE to let me feel   ?

## ?? Assistant

Assistant A.T.: 20261203-09:25:36

Sure. Here is a self-contained IIFE you can paste directly into Chrome DevTools Console while your AI Chat Explorer is open.

It will:

1. Find all `.ptt-txt` elements.
2. Split their text at `\n`.
3. Wrap each logical line in an invisible-to-the-eye `<span>`.
4. Highlight the line under your mouse.
5. Print the line number and text in the Console.

<CodeBlock language="javascript" editable>
(() => {
    const containers = document.querySelectorAll(".ptt-txt");

    containers.forEach(pttTxt => {
        // Avoid wrapping the same container twice.
        if (pttTxt.dataset.lineWrapped) return;

        const originalText = pttTxt.textContent;
        const lines = originalText.split(/\r\n|\n|\r/);
        const fragment = document.createDocumentFragment();

        lines.forEach((text, i) => {
            const span = document.createElement("span");

            span.className = "ptt-line";
            span.dataset.line = i + 1;
            span.textContent = text;

            // Keep each logical line on its own row.
            span.style.display = "block";
            span.style.minHeight = "1em";

            fragment.appendChild(span);
        });

        pttTxt.replaceChildren(fragment);
        pttTxt.dataset.lineWrapped = "1";

        // Hover detection.
        pttTxt.addEventListener("pointerover", e => {
            const line = e.target.closest(".ptt-line");
            if (!line || !pttTxt.contains(line)) return;

            // Remove previous highlight.
            pttTxt.querySelectorAll(".ptt-line.hovered")
                .forEach(el => el.classList.remove("hovered"));

            line.classList.add("hovered");

            console.log(
                "Line:", line.dataset.line,
                "Text:", line.textContent
            );
        });
    });

    // Add temporary hover styling.
    const style = document.createElement("style");
    style.textContent = `
        .ptt-line.hovered {
            background: rgba(0, 120, 255, 0.15);
            outline: 1px solid rgba(0, 120, 255, 0.5);
        }
    `;
    document.head.appendChild(style);

    console.log(
        "Line wrapper installed:",
        containers.length,
        "containers"
    );
})();
</CodeBlock>

**What to observe:**

- The original text should look almost identical.
- Move your mouse over different lines.
- The current line gets a light blue background.
- Each line has its own `<span>` in F12 Elements.
- Expand `.ptt-txt` in Elements to inspect the newly created spans.

**One caveat:** this is a temporary experiment. It replaces the original child nodes, so don't use it on a container whose child elements or event listeners you need to preserve.

Once you've tested it, we can turn this into a reusable function for `explorer2.js`, including handling newly rendered `.ptt-txt` elements.

## ?? User

User A.T.: 20261203-09:28:24

this works , an, how to just print some log on console and disp some hovering copy of curr line of text ,but do not add any effcets like the mouse-following   ?

## ?? Assistant

Assistant A.T.: 20261203-09:29:36

Yes. I suggest using the browser's **native `title` tooltip**.

This gives you exactly two things:

1. When hovering a line, print its line number and text in Console.
2. Display a small tooltip containing a copy of that line's text.
3. No custom mouse-following UI, no bounding box, no highlighting.

Since your previous IIFE has already created `.ptt-line` elements, try this second IIFE:

<CodeBlock language="javascript" editable>
(() => {
    document.querySelectorAll(".ptt-txt").forEach(container => {

        // Remove the previous experiment's visual highlighting.
        document.querySelectorAll("style").forEach(style => {
            if (style.textContent.includes(".ptt-line.hovered")) {
                style.remove();
            }
        });

        container.querySelectorAll(".ptt-line").forEach(line => {

            // Native browser tooltip.
            line.title = line.textContent;

            // Remove any previous highlight.
            line.classList.remove("hovered");
        });

        console.log("Native line tooltips enabled:", container);
    });

    console.log("Ready. Hover over any text line.");
})();
</CodeBlock>

**What you'll see:**

<box border radius="lg" padding={3} gap={3}>
  <text color="secondary" size="xs" weight="medium">ILLUSTRATION</text>
  <box background="surface-secondary" radius="md" padding={3} gap={2}>
    First line of text

    <box gap={1}>
      Second line of text
      <box background="surface" border radius="md" padding={2} maxWidth="100%">
        <text size="sm">Second line of text</text>
      </box>
    </box>
    Third line of text
  </box>
  <caption>The tooltip appears near the hovered line, not attached to or following the mouse cursor.</caption>
</box>

One detail: your original IIFE's event listener remains installed, so it will continue printing the console log. The new IIFE removes its visual styling but preserves that logging behavior.

This is a nice lightweight solution for your `ptt-txt` inspector.

## ?? User

User A.T.: 20261203-09:30:15

it only disp a bunch of 'Ready. Hover over any text line.' , but not print on console and not disp any balloon   ?

## ?? Assistant

Assistant A.T.: 20261203-09:31:26

Ah, I see the problem. My previous IIFE only assigned the native `title` attribute; it relied on the event listener from your first IIFE to print the logs.

Let's make this completely self-contained.

This version:
- Prints the current line's number and text in Console.
- Displays a small tooltip containing a copy of the current line.
- Positions the tooltip relative to the line, NOT relative to the mouse.
- Does not highlight the line or draw a bounding box.

<CodeBlock language="javascript" editable>
(() => {
    // Install tooltip CSS.
    const style = document.createElement("style");
    style.id = "ptt-hover-copy-style";

    style.textContent = `
        .ptt-line {
            position: relative;
        }

        .ptt-line.ptt-show-copy::after {
            content: attr(data-hover-copy);
            position: absolute;
            left: 0;
            top: 100%;
            z-index: 999999;
            background: #fffde6;
            color: #222;
            border: 1px solid #999;
            border-radius: 4px;
            padding: 5px 9px;
            font-size: 12px;
            line-height: 1.5;
            white-space: pre-wrap;
            max-width: 500px;
            width: max-content;
            box-shadow: 0 2px 6px #0003;
            pointer-events: none;
        }
    `;

    document.getElementById(style.id)?.remove();
    document.head.appendChild(style);

    let lastLine = null;

    document.querySelectorAll(".ptt-txt").forEach(container => {

        container.addEventListener("pointerover", e => {
            const line = e.target.closest(".ptt-line");

            if (!line || !container.contains(line)) return;

            // Ignore movement within the same line.
            if (line.contains(e.relatedTarget)) return;

            if (lastLine) {
                lastLine.classList.remove("ptt-show-copy");
            }

            lastLine = line;

            const text = line.textContent;
            const number = line.dataset.line;

            // Console output.
            console.log(
                `[PTT line ${number}]`,
                text
            );

            // Tooltip content.
            line.dataset.hoverCopy = text;
            line.classList.add("ptt-show-copy");
        });

        container.addEventListener("pointerleave", () => {
            if (lastLine) {
                lastLine.classList.remove("ptt-show-copy");
                lastLine = null;
            }
        });
    });

    console.log("PTT hover-copy installed.");
})();
</CodeBlock>

**Expected behavior:**

<box border radius="lg" padding={3} gap={2}>
  <text color="secondary" size="xs" weight="medium">ILLUSTRATION</text>
  <box background="surface-secondary" radius="md" padding={3} gap={3}>
    First line of text

    <box gap={1}>
      Second line of text
      <box background="#fffde6" theme="light" border={{size:1,color:"#aaa"}} radius="sm" padding={2} width="90%">
        <text color="#222" size="sm">Second line of text</text>
      </box>
    </box>
    Third line of text
  </box>
  <caption>The tooltip is anchored below the current line. It doesn't follow your cursor.</caption>
</box>

**One important note:** this assumes your previous IIFE has already created `.ptt-line` spans. If Explorer replaces its `.ptt-txt` contents dynamically, the new content will need the line wrappers and event listener installed again.

If this works, we can next make it work automatically for newly rendered `.ptt-txt` nodes using a `MutationObserver`.

## ?? User

User A.T.: 20261203-09:31:46

i know the problem , the created `.ptt-line` elements  is not created , i want an stand alone iife  ?

## ?? Assistant

Assistant A.T.: 20261203-09:32:52

Exactly. Let's make it fully standalone. This IIFE does everything itself: finds `.ptt-txt`, creates `.ptt-line` elements from newline-separated text, installs hover detection, prints console logs, and displays a tooltip anchored below the current line.

Paste directly into Chrome DevTools Console:

<CodeBlock language="javascript" editable>
(() => {
    // 1. Find all text containers
    const containers = document.querySelectorAll(".ptt-txt");

    if (!containers.length) {
        console.warn("No .ptt-txt elements found.");
        return;
    }

    // 2. Install tooltip CSS
    document.getElementById("ptt-hover-copy-style")?.remove();

    const style = document.createElement("style");
    style.id = "ptt-hover-copy-style";
    style.textContent = `
        .ptt-line {
            display: block;
            position: relative;
            min-height: 1em;
        }

        .ptt-line.ptt-show-copy::after {
            content: attr(data-hover-copy);
            position: absolute;
            left: 0;
            top: 100%;
            z-index: 999999;
            background: #fffde6;
            color: #222;
            border: 1px solid #999;
            border-radius: 4px;
            padding: 5px 9px;
            font-size: 12px;
            line-height: 1.5;
            white-space: pre-wrap;
            max-width: 500px;
            width: max-content;
            box-shadow: 0 2px 6px #0003;
            pointer-events: none;
        }
    `;
    document.head.appendChild(style);

    // 3. Process each container
    let totalLines = 0;

    containers.forEach(container => {
        // Remove previous experimental wrappers if present.
        const originalText = container.textContent;
        const lines = originalText.split(/\r\n|\n|\r/);

        const fragment = document.createDocumentFragment();

        lines.forEach((text, i) => {
            const span = document.createElement("span");

            span.className = "ptt-line";
            span.dataset.line = i + 1;
            span.textContent = text;

            fragment.appendChild(span);
            totalLines++;
        });

        container.replaceChildren(fragment);

        // 4. Hover detection
        container.addEventListener("pointerover", e => {
            const line = e.target.closest(".ptt-line");

            if (!line || !container.contains(line)) return;

            // Ignore movement inside the same line.
            if (line.contains(e.relatedTarget)) return;

            container.querySelectorAll(".ptt-show-copy")
                .forEach(el => el.classList.remove("ptt-show-copy"));

            const text = line.textContent;

            console.log(
                `[PTT line ${line.dataset.line}]`,
                text
            );

            line.dataset.hoverCopy = text;
            line.classList.add("ptt-show-copy");
        });

        container.addEventListener("pointerleave", () => {
            container.querySelectorAll(".ptt-show-copy")
                .forEach(el => el.classList.remove("ptt-show-copy"));
        });
    });

    console.log(
        `PTT hover-copy installed: ${containers.length} containers, ${totalLines} lines.`
    );
})();
</CodeBlock>

**Expected result:**

- F12 Elements: `.ptt-txt` now contains individual `.ptt-line` spans.
- Console: prints the line number and text when you hover.
- Webpage: displays a small text tooltip below the hovered line.
- No mouse-following effect and no bounding-box highlighting.

One caveat: this replaces the original child DOM nodes, so use it only on plain-text containers.

A useful next improvement would be adding a `MutationObserver` so newly arriving ChatGPT messages are automatically processed too.

## Attachments

- sediment://file_000000004fec8207846a767399cce65d
- 2026_12_03_周四__9_21_44.07_AI_Chat_Explorer___Google_Chrome_for_Testing.webp
