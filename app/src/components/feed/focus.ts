"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

/**
 * Which card of a scrolling list is "in focus": the one that shows the most of itself between
 * the sticky bars. Only that card plays its video and wears the gradient on its funding bar,
 * so a screen never has two of either.
 *
 * One IntersectionObserver for the whole list (not one per card), and components subscribe to
 * their own yes/no answer, so a scroll re-renders the two cards whose answer changed and
 * nothing else.
 */
class FocusTracker {
  private visible = new Map<string, number>();
  private ids = new Map<Element, string>();
  private focused: string | null = null;
  private listeners = new Set<() => void>();
  private observer: IntersectionObserver | null = null;

  constructor(private readonly rootMargin: string) {}

  private ensureObserver(): IntersectionObserver {
    this.observer ??= new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = this.ids.get(entry.target);
          if (id === undefined) continue;
          if (entry.isIntersecting) this.visible.set(id, entry.intersectionRect.height);
          else this.visible.delete(id);
        }
        this.recompute();
      },
      {
        rootMargin: this.rootMargin,
        // Enough steps that the answer follows a slow scroll; each is one callback at most.
        threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1],
      },
    );
    return this.observer;
  }

  private recompute(): void {
    let best: string | null = null;
    // A card has to show a fair part of itself (a third of a phone screen) to count.
    let bestHeight = 160;
    for (const [id, height] of this.visible) {
      if (height > bestHeight) {
        best = id;
        bestHeight = height;
      }
    }
    if (best !== this.focused) {
      this.focused = best;
      this.listeners.forEach((listener) => listener());
    }
  }

  observe(element: Element, id: string): () => void {
    this.ids.set(element, id);
    this.ensureObserver().observe(element);
    return () => {
      this.observer?.unobserve(element);
      this.ids.delete(element);
      this.visible.delete(id);
      this.recompute();
    };
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get = (): string | null => this.focused;

  disconnect(): void {
    this.observer?.disconnect();
    this.observer = null;
  }
}

/** A tracker for one list. `rootMargin` takes the sticky bars off the viewport. */
export function useFocusTracker(rootMargin = "-56px 0px -64px 0px"): FocusTracker {
  const [tracker] = useState(() => new FocusTracker(rootMargin));
  useEffect(() => () => tracker.disconnect(), [tracker]);
  return tracker;
}

export type { FocusTracker };

/** Registers a card's element; returns the ref callback to put on it. */
export function useFocusTarget(tracker: FocusTracker, id: string) {
  const [element, setElement] = useState<Element | null>(null);
  useEffect(() => (element ? tracker.observe(element, id) : undefined), [tracker, element, id]);
  return useCallback((node: Element | null) => setElement(node), []);
}

/** Whether this card is the one in focus. Re-renders only when that answer changes. */
export function useIsFocused(tracker: FocusTracker, id: string): boolean {
  return useSyncExternalStore(
    tracker.subscribe,
    () => tracker.get() === id,
    () => false,
  );
}
