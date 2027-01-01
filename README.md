# Polymer Graph Sketcher

[![Tests](https://github.com/GenieTim/polymer-graph-sketcher/actions/workflows/test.yml/badge.svg)](https://github.com/GenieTim/polymer-graph-sketcher/actions/workflows/test.yml)

Create 2D sketches of Polymers:
With this software, you can sketch bead-spring networks in 2D.

![Loading an example network, moving a crosslink, relaxing the network, and exporting it as an image](./examples/demo.gif)

Example:

![Illustration of a bead-spring model created with this software](./examples/graph-example-1.svg)

## Contents

- [Usage](#usage)
  - [Interface Overview](#interface-overview)
  - [Examples](#examples)
  - [Drawing Tools](#drawing-tools)
  - [Selecting](#selecting)
  - [Editing](#editing)
  - [Zoom and Snapping](#zoom-and-snapping)
  - [Properties](#properties)
  - [Generators](#generators)
  - [Simulation and Clean-Up](#simulation-and-clean-up)
  - [Saving and Opening](#saving-and-opening)
  - [Exporting Images](#exporting-images)
  - [Movie Recording](#movie-recording)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Citing](#citing)
- [Development](#development)
- [Acknowledgement](#acknowledgement)

## Usage

This app is published here: [polymer-graph-sketcher](https://genietim.github.io/polymer-graph-sketcher/).

It is free to use, but you are asked to [cite it](#citing) when you publish images generated with it.

### Interface Overview

- **Top**: the menus with all commands and their shortcuts, undo and redo, and the export button
- **Left**: the [drawing tools](#drawing-tools)
- **Right**: the side panel with the tabs "Properties", "Generate" and "Tools". The button at the top right hides and shows it; in narrow windows, it is hidden at first
- **Bottom**: what the current tool does, the size of the graph, the zoom level, and whether your drawing is saved in this browser

### Examples

An empty drawing offers examples to start from: a linear chain, a polymer network, a bottlebrush and a star polymer. Later, find them under "Generate > Examples…". Loading one replaces your drawing, which you can undo.

### Drawing Tools

- **Select** (`S`): Select and move items, see [Selecting](#selecting)
- **Add vertex** (`V`): Click on the canvas to add a vertex
- **Add edge** (`E`): Click a vertex, then the one to connect it to
- **Add arrow** (`Shift+A`): Click the vertex where the arrow starts, then the one where it ends
- **Add random walk** (`R`): Click where a chain of connected vertices starts, see [Generators](#generators)
- **Erase** (`X`): Click a vertex, edge or arrow to delete it

### Selecting

With the select tool:

- Click a vertex, edge or arrow to select only that one
- Hold `Shift` (or `Ctrl/Cmd`) to add to the selection, or to remove from it
- Double-click to select the whole chain
- Drag a box around vertices to select them
- Click on the empty canvas to clear the selection
- Drag a selected vertex to move all selected ones

Edges and arrows also count as selected if both of their ends are.

### Editing

Copy, cut, paste, duplicate and delete what is selected with the "Edit" menu or the usual shortcuts. All changes can be undone.

### Zoom and Snapping

Zoom with the "View" menu or the buttons at the bottom right; "Fit to window" shows the whole canvas. Zooming does not change exported images. "Snap to grid" and "Snap to vertices", also in the "View" menu, help to align vertices.

### Properties

This tab shows and changes the style of the selected items, and tells which ones. "mixed" means that they differ.

If the current tool draws something that is not selected, the tab shows the style of _new_ items instead. To draw in the style of the selected items, click "Use as default".

With nothing selected, it also shows the settings of the canvas: its size, whether the elements resize with it, and the colours of the background and the border.

### Generators

In the "Generate" tab:

- **Random walk**, used by the tool of that name: the distance between the vertices, the maximum angle between steps, and the number of steps
- **Side chains**, added to the selected vertices with exactly two neighbours: their length, how likely they are to spawn, and the randomness of their length and angle

### Simulation and Clean-Up

In the "Tools" tab and menu:

- Force balance: Adjust vertex positions to balance forces in the graph, similar to what's documented [here](https://pubs.acs.org/doi/10.1021/acs.macromol.9b01766)
- Position equilibration: Refine vertex positions by moving them away from each other, at most one radius approximately
- Disable periodic boundaries: Turn off the periodic boundary conditions (PBC). The simulation tools then use the direct distances between vertices, which stay in the box rather than wrapping around to the other side
- Remove duplicate edges: Eliminate further edges between the same two vertices
- Remove self-edges: Remove edges that connect a vertex to itself
- Remove bifunctional nodes: Remove vertices that have exactly two connections, and merge these two to one
- Merge edges by colour: Combine the edges of the chosen colour
- Select by stroke colour: Select vertices by the colour of their outline

### Saving and Opening

Your drawing is saved in this browser shortly after every change, and is back when you return. The status at the bottom right tells whether that worked. "File > Clear saved state" removes it from the browser; your current drawing stays open, and is saved again once you change it.

To keep or share a drawing, use "File > Save", which downloads a JSON file. Open it again with "File > Open…".

### Exporting Images

"Export image…" (`Ctrl/Cmd+E`) creates a PNG or SVG:

- **Size**: common widths of journal columns and slides, or a custom one in mm or pixels. The dialog shows the resulting number of pixels
- **Transparent background** and **border**: by default, images are transparent and have no border

Download the image, or copy it to the clipboard. "Copy as PNG" and "Copy as SVG" do the latter directly, with the settings you used last.

### Movie Recording

Create stop-motion movies: capture states of your graph one after the other, and export them as a video with smooth transitions in between.

1. Choose "Tools > Record movie" and click "Start recording"
2. Click "Capture frame", or press `F`, to capture the current state of the graph. The captured frames are shown below
3. Set the "Duration", i.e., how long the transition _to_ the next captured frame takes. It can be different for each capture; the last captured frame is also shown for its duration at the end
4. Change the graph, and capture again. Repeat steps 3 and 4 as often as you like; "Remove last" discards the latest capture
5. Click "Stop"
6. Choose how to create the movie:
   - **Interpolate**: If enabled, vertices move smoothly from one capture to the next, while added edges and arrows grow and removed ones shrink. If disabled, each capture is shown as a static image for its duration
   - **Linear or cubic**: With "Linear", vertices move on straight paths. With "Cubic", they follow smooth curves (Catmull-Rom splines) through all captured positions, without abrupt changes of direction; this needs at least three captures
   - **Resolution**: Full HD, 1440p or 4K (default). The canvas is scaled to fit into this resolution, keeping its aspect ratio
7. Click "Create movie". Encoding takes as long as the movie itself; keep the tab open and visible meanwhile. The movie is then downloaded as a WebM video file

To animate a simulation, capture a frame, run some force balance or position equilibration steps, and capture again.

## Keyboard Shortcuts

Press `?` in the app for the complete list. The menus show them, too.

| Shortcut | Command |
| --- | --- |
| `S`, `V`, `E`, `Shift+A`, `R` | Select, add vertex, edge, arrow, random walk |
| `X` (also `D`, `L`, `W`) | Erase |
| `A` or `Ctrl/Cmd+A` | Select all |
| `C` or `Escape` | Clear the selection |
| `I` | Invert the selection |
| `H` | Select the whole chain |
| `Backspace` or `Delete` | Delete the selected items |
| Arrow keys, with `Shift` in larger steps | Move the selected vertices |
| `Ctrl/Cmd+C`, `X`, `V`, `D` | Copy, cut, paste, duplicate |
| `Ctrl/Cmd+Z` | Undo |
| `Ctrl/Cmd+Shift+Z` or `Ctrl/Cmd+Y` | Redo |
| `Ctrl/Cmd+S`, `O`, `E` | Save, open, export image |
| `Ctrl/Cmd` with `+`, `-`, `0` | Zoom in, out, to 100% |
| `Shift+1` | Fit to window |
| `F` | Capture a movie frame, while recording |

## Citing

If you publish images or movies made with this app, please cite it. "Help > Cite…" provides the reference as text and BibTeX.

## Development

Steps to code:

1. Clone this repository, e.g. with `git clone git@github.com:GenieTim/polymer-graph-sketcher.git`,
2. Switch the folder to this repository, e.g. with `cd polymer-graph-sketcher`
3. Install the dependencies, e.g. with `npm install`
4. Build and run, e.g. with `npm run dev`

## Acknowledgement

This development of this code was done for projects supported by the Swiss National Science Foundation (SNSF project 200021_204196).
