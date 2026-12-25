# Polymer Graph Sketcher

[![Tests](https://github.com/GenieTim/polymer-graph-sketcher/actions/workflows/test.yml/badge.svg)](https://github.com/GenieTim/polymer-graph-sketcher/actions/workflows/test.yml)

Create 2D sketches of Polymers:
With this software, you can sketch bead-spring networks in 2D.

Example:

![Illustration of a bead-spring model created with this software](./examples/graph-example-1.svg)

## Contents

- [Polymer Graph Sketcher](#polymer-graph-sketcher)
  - [Contents](#contents)
  - [Usage](#usage)
    - [Interface Overview](#interface-overview)
    - [Drawing Modes](#drawing-modes)
    - [Settings](#settings)
      - [Edge Settings](#edge-settings)
      - [Vertex Settings](#vertex-settings)
      - [Canvas Settings](#canvas-settings)
    - [Generators](#generators)
      - [Random Walk Generator](#random-walk-generator)
      - [Side Chain Generator](#side-chain-generator)
    - [Tools](#tools)
    - [Auto-Save and State Persistence](#auto-save-and-state-persistence)
    - [Export Options](#export-options)
    - [Movie Recording](#movie-recording)
      - [How to Use](#how-to-use)
  - [Keyboard Shortcuts](#keyboard-shortcuts)
    - [General Actions](#general-actions)
    - [Interaction Modes](#interaction-modes)
  - [Development](#development)
  - [Acknowledgement](#acknowledgement)

## Usage

This app is published here: [polymer-graph-sketcher](https://genietim.github.io/polymer-graph-sketcher/).

It is free to use, but you are asked to cite this repository when you publish images generated with it.

### Interface Overview

The Polymer Graph Sketcher interface consists of a canvas where you draw your polymer graphs, and a control panel with various settings and tools.

Note that you can only select vertices/nodes, and not edges.
Edges are selected by the two connected vertices/nodes.

### Drawing Modes

You can switch between different drawing modes using the dropdown menu or keyboard shortcuts:

- Add vertex (V): Add individual nodes to your graph. For settings, see [Vertex Settings](#vertex-settings)
- Add random walk (R): Generate a chain of connected nodes, see [Random Walk Generator](#random-walk-generator)
- Select vertices (S): Select individual nodes; adds the node you click on to the selection
- Select chains (H): Select entire chains of nodes; selects all nodes connected to the one you click on
- Add edge (E): Connect existing nodes with edges. To adjust these, see [Edge Settings](#edge-settings)
- Delete vertex (D): Remove nodes from the graph. Deletes the nodes you click on.
- Delete edge (L): Remove edges from the graph: deletes the edges between the nodes you select.

### Settings

#### Edge Settings

These settings affect both new as well as edges between the currently selected nodes.

- Edge color: Choose the color for edges
- Line width: Set the thickness of the edges

#### Vertex Settings

These settings affect both new as well as currently selected nodes/vertices.

- Vertex radius: Set the size of the nodes
- Vertex fill color: Choose the interior color of nodes
- Vertex stroke width: Set the thickness of the node outline
- Vertex stroke color: Choose the color for the node outline

#### Canvas Settings

- Canvas width and height: Adjust the size of the drawing area
- Resize elements: Toggle whether elements should resize when the canvas is resized
- Background color: Set the canvas background color
- Border color: Set the color of the box border

### Generators

#### Random Walk Generator

- Step size: Set the distance between nodes in the random walk
- Maximum step angle: Set the maximum angle change between steps
- Number of steps: Set how many nodes to generate in the walk

#### Side Chain Generator

- Side-chain length: Set the length of generated side chains
- Side-chain spawn probability: Set how likely side chains are to spawn
- Side-chain length randomness: Add variability to side chain lengths
- Side-chain angle randomness: Add variability to side chain angles

### Tools

These tools can be undone like any other change (`Ctrl/Cmd + z`).

- Remove duplicate edges: Eliminate any edges between the same two nodes in the graph
- Remove self-edges: Remove any edges that connect a node to itself
- Force balance step: Adjust node positions to balance forces in the graph, similar to what's documented [here](https://pubs.acs.org/doi/10.1021/acs.macromol.9b01766)
- Position equilibration step: Further refine node positions by moving them away from each other, at most one radius approximately
- Remove bifunctional nodes: Remove nodes that have exactly two connections, merge these two connections to one
- Merge connection by edge color: Combine edges of the same color
- Select vertices with stroke: Select nodes based on their outline color
- Disable PBC: Turn off the periodic boundary conditions. This also applies to the simulation tools: force balance and position equilibration then use the direct distances between nodes, and nodes stay in the box rather than wrapping around to the other side

### Auto-Save and State Persistence

The application automatically saves your work to your browser's local storage:

- **Automatic saving**: Your graph and settings are saved every 30 seconds
- **Save on exit**: Your work is automatically saved when you close or reload the page
- **Auto-restore**: When you return to the application, your previous work is automatically loaded
- **Clear saved state**: Use the "Clear saved state" button to start fresh (this will not affect your current canvas)

This feature ensures you never lose your work due to accidental page refreshes or browser closures.

### Export Options

- Save as image: Export the graph as a PNG image
- Save as SVG: Export the graph as an SVG file
- Export graph: Save the graph data as a JSON file for later import

These tools and settings allow for the creation of complex polymer graphs, from simple linear chains to branched structures with side chains. The various export options ensure that your work can be saved and used in different formats as needed.

The import of the JSON file is offered at the bottom of the tools.

### Movie Recording

Create stop-motion movies: capture states of your graph one after the other, and export them as a video with smooth transitions in between.

#### How to Use

1. Open the "Movie Recording" section in the controls and click "Start Recording"
2. Click "Capture Frame", or press `f`, to capture the current state of the graph
3. Set the "Duration per frame", i.e., how long the transition _to_ the next captured frame takes. It can be different for each capture; the last captured frame is also shown for its duration at the end
4. Change the graph, and capture again. Repeat steps 3 and 4 as often as you like; "Remove Last" discards the latest capture
5. Click "Stop Recording"
6. Choose how to create the movie:
   - **Interpolate between frames**: If enabled, nodes move smoothly from one capture to the next, while added edges and arrows grow and removed ones shrink. If disabled, each capture is shown as a static image for its duration
   - **Interpolation of positions**: With "Linear", nodes move on straight paths. With "Cubic", they follow smooth curves (Catmull-Rom splines) through all captured positions, without abrupt changes of direction; this needs at least three captures
   - **Movie resolution**: Full HD, 1440p or 4K (default). The canvas is scaled to fit into this resolution, keeping its aspect ratio
7. Click "Create Stop-Motion Movie". Encoding takes as long as the movie itself; keep the tab open and visible meanwhile. The movie is then downloaded as a WebM video file

To animate a simulation, capture a frame, run some force balance or position equilibration steps (see [Tools](#tools)), and capture again.

## Keyboard Shortcuts

The Polymer Graph Sketcher supports the following keyboard shortcuts for quick access to various functions:

### General Actions

- `Ctrl/Cmd + s`: Save canvas as image and export graph
- `Ctrl/Cmd + z`: Undo last action
- `Ctrl/Cmd + Shift + z` or `Ctrl/Cmd + y`: Redo last undone action
- `a`: Select <u>a</u>ll nodes
- `c` or `Escape`: <u>C</u>lear selection
- `i`: <u>i</u>nvert selection
- `Backspace` or `Delete`: Delete selected nodes
- `f`: Take a snapshot/<u>f</u>rame (in stop motion movie recording mode)

### Interaction Modes

- `d`: Switch to "<u>d</u>elete vertex" mode
- `r`: Switch to "<u>r</u>andom walk" mode
- `l`: Switch to "de<u>l</u>ete edge" mode
- `s`: Switch to "<u>s</u>elect vertex" mode
- `h`: Switch to "select c<u>h</u>ains" mode
- `v`: Switch to "add <u>v</u>ertex" (add node) mode
- `e`: Switch to "add <u>e</u>dge" mode
- `A` (`Shift + a`): Switch to "add <u>A</u>rrow" mode
- `w`: Switch to "delete arro<u>w</u>" mode

These shortcuts provide quick access to common actions and interaction modes, enhancing the efficiency of working with the Polymer Graph Sketcher.

## Development

Steps to code:

1. Clone this repository, e.g. with `git clone git@github.com:GenieTim/polymer-graph-sketcher.git`,
2. Switch the folder to this repository, e.g. with `cd polymer-graph-sketcher`
3. Install the dependencies, e.g. with `npm install`
4. Build and run, e.g. with `npm run dev`

## Acknowledgement

This development of this code was done for projects supported by the Swiss National Science Foundation (SNSF project 200021_204196).
