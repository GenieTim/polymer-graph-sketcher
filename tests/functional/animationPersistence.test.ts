import { describe, it, expect, beforeEach } from "vitest";
import { Graph } from "../../src/models";
import { GlobalSettings } from "../../src/utils/GlobalSettings";
import { StorageService, SerializedState } from "../../src/services/StorageService";

describe("Animation Persistence", () => {
  let graph: Graph;
  let settings: GlobalSettings;
  let canvas: HTMLCanvasElement;

  beforeEach(() => {
    graph = new Graph();
    settings = GlobalSettings.instance;
    
    // Create a canvas element for MovieFacade
    canvas = document.createElement("canvas");
    canvas.width = 800;
    canvas.height = 600;
  });

  describe("Backward Compatibility", () => {
    it("should import old JSON format without animations field", () => {
      // Create a legacy format JSON (without animations)
      const legacyData: SerializedState = {
        version: "1.0",
        timestamp: "2024-01-01T00:00:00.000Z",
        graph: {
          nodes: {
            "0": {
              id: 0,
              coordinates: { x: 100, y: 100 },
              radius: 5,
              strokeWidth: 1,
              fillColor: "#ffffff",
              strokeColor: "#000000"
            }
          },
          edges: [],
          arrows: []
        },
        settings: {
          canvasSize: { x: 800, y: 600 },
          backgroundColor: "#ffffff"
        }
      };

      // Should deserialize successfully
      const result = StorageService.deserialize(legacyData, graph, settings);
      
      expect(result.success).toBe(true);
      expect(result.animations).toBeUndefined();
      expect(graph.getNrOfNodes()).toBe(1);
    });

    it("should import even older JSON format (graph data only)", () => {
      // Create very old format (just graph data)
      const veryOldData: any = {
        nodes: {
          "0": {
            id: 0,
            coordinates: { x: 50, y: 50 },
            radius: 5,
            strokeWidth: 1,
            fillColor: "#ffffff",
            strokeColor: "#000000"
          }
        },
        edges: [],
        arrows: []
      };

      // Should deserialize successfully
      const result = StorageService.deserialize(veryOldData, graph, settings);
      
      expect(result.success).toBe(true);
      expect(result.animations).toBeUndefined();
      expect(graph.getNrOfNodes()).toBe(1);
    });
  });

  describe("Animation Serialization", () => {
    it("should serialize graph without animations if none exist", () => {
      // Add some nodes
      graph.setNode({
        id: 0,
        coordinates: { x: 100, y: 100 },
        radius: 5,
        strokeWidth: 1,
        fillColor: "#ffffff",
        strokeColor: "#000000"
      } as any);

      const state = StorageService.serialize(graph, settings, null);
      
      expect(state.graph).toBeDefined();
      expect(state.settings).toBeDefined();
      expect(state.animations).toBeUndefined();
    });

    it("should serialize and deserialize stop-motion frame data", () => {
      // Add some nodes to the graph
      graph.setNode({
        id: 0,
        coordinates: { x: 100, y: 100 },
        radius: 5,
        strokeWidth: 1,
        fillColor: "#ff0000",
        strokeColor: "#000000"
      } as any);

      graph.setNode({
        id: 1,
        coordinates: { x: 200, y: 200 },
        radius: 5,
        strokeWidth: 1,
        fillColor: "#00ff00",
        strokeColor: "#000000"
      } as any);

      // Create animation data structure
      const animationData = {
        stopMotion: {
          frames: [
            {
              graphState: {
                nodes: [
                  {
                    id: 0,
                    x: 100,
                    y: 100,
                    radius: 5,
                    strokeWidth: 1,
                    fillColor: "#ff0000",
                    strokeColor: "#000000"
                  }
                ],
                edges: [],
                arrows: [],
                zigzagSpacing: 4,
                zigzagLength: 3,
                zigzagEndLengths: 1.5
              },
              duration: 500,
              timestamp: Date.now()
            }
          ],
          frameDuration: 500,
          isRecording: false
        }
      };

      // Serialize with animations
      const state = StorageService.serialize(graph, settings, animationData);
      
      expect(state.animations).toBeDefined();
      expect(state.animations?.stopMotion).toBeDefined();
      expect(state.animations?.stopMotion?.frames).toHaveLength(1);
      expect(state.animations?.stopMotion?.frames[0].graphState.nodes).toHaveLength(1);

      // Deserialize
      const newGraph = new Graph();
      const result = StorageService.deserialize(state, newGraph, settings);
      
      expect(result.success).toBe(true);
      expect(result.animations).toBeDefined();
      expect(result.animations?.stopMotion?.frames).toHaveLength(1);
    });

    it("should serialize and deserialize recorded edges data", () => {
      // Add nodes
      graph.setNode({
        id: 0,
        coordinates: { x: 100, y: 100 },
        radius: 5,
        strokeWidth: 1,
        fillColor: "#ffffff",
        strokeColor: "#000000"
      } as any);

      graph.setNode({
        id: 1,
        coordinates: { x: 200, y: 200 },
        radius: 5,
        strokeWidth: 1,
        fillColor: "#ffffff",
        strokeColor: "#000000"
      } as any);

      // Create animation data with recorded edges
      const animationData = {
        recordedEdges: {
          edges: [
            {
              type: "add" as const,
              fromNodeId: 0,
              toNodeId: 1,
              color: "#000000",
              weight: 2
            }
          ],
          isRecording: false
        }
      };

      // Serialize
      const state = StorageService.serialize(graph, settings, animationData);
      
      expect(state.animations).toBeDefined();
      expect(state.animations?.recordedEdges).toBeDefined();
      expect(state.animations?.recordedEdges?.edges).toHaveLength(1);

      // Deserialize
      const newGraph = new Graph();
      newGraph.setNode({
        id: 0,
        coordinates: { x: 100, y: 100 },
        radius: 5,
        strokeWidth: 1,
        fillColor: "#ffffff",
        strokeColor: "#000000"
      } as any);

      newGraph.setNode({
        id: 1,
        coordinates: { x: 200, y: 200 },
        radius: 5,
        strokeWidth: 1,
        fillColor: "#ffffff",
        strokeColor: "#000000"
      } as any);

      const result = StorageService.deserialize(state, newGraph, settings);
      
      expect(result.success).toBe(true);
      expect(result.animations).toBeDefined();
      expect(result.animations?.recordedEdges?.edges).toHaveLength(1);
      expect(result.animations?.recordedEdges?.edges[0].type).toBe("add");
    });
  });

  describe("JSON Readability", () => {
    it("should produce human-readable JSON with proper formatting", () => {
      // Add nodes and edges
      graph.setNode({
        id: 0,
        coordinates: { x: 100, y: 100 },
        radius: 5,
        strokeWidth: 1,
        fillColor: "#ffffff",
        strokeColor: "#000000"
      } as any);

      graph.setNode({
        id: 1,
        coordinates: { x: 200, y: 200 },
        radius: 5,
        strokeWidth: 1,
        fillColor: "#ffffff",
        strokeColor: "#000000"
      } as any);

      graph.addEdge(0, 1, "#000000", 2);

      // Create animation data
      const animationData = {
        stopMotion: {
          frames: [
            {
              graphState: {
                nodes: [
                  { id: 0, x: 100, y: 100, radius: 5, strokeWidth: 1, fillColor: "#ffffff", strokeColor: "#000000" }
                ],
                edges: [],
                arrows: []
              },
              duration: 500,
              timestamp: Date.now()
            }
          ],
          frameDuration: 500,
          isRecording: false
        }
      };

      const state = StorageService.serialize(graph, settings, animationData);
      const jsonString = JSON.stringify(state, null, 2);

      // Check that the JSON is properly formatted
      expect(jsonString).toContain("\"version\":");
      expect(jsonString).toContain("\"timestamp\":");
      expect(jsonString).toContain("\"graph\":");
      expect(jsonString).toContain("\"settings\":");
      expect(jsonString).toContain("\"animations\":");
      expect(jsonString).toContain("\"stopMotion\":");
      
      // Check for proper indentation (human-readable)
      expect(jsonString.split('\n').length).toBeGreaterThan(10);
    });
  });
});
