/**
 * Timing helpers kept in an object so tests can replace them (`vi.spyOn(scheduler, "nextPaint")`).
 */
export const scheduler = {
  /**
   * Resolve once the browser has had a chance to paint: after an animation frame and one more task. Falls back
   * to a 100 ms timer when frames do not run (a background tab), so an export never waits for the tab to be shown.
   */
  nextPaint(): Promise<void> {
    return new Promise<void>((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(fallback);
        resolve();
      };
      const fallback = setTimeout(finish, 100);
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => setTimeout(finish, 0));
      else setTimeout(finish, 0);
    });
  },
};
