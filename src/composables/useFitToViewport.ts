import { nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, watch, type Ref, type WatchSource } from 'vue';

/** The scroll container of the WebApplication shell; the page lives inside it. */
const SHELL_CONTAINER_SELECTOR = '#main-content-container';
/** Space kept free below the element so that nothing touches the edge of the screen. */
const BOTTOM_GAP_PX = 8;

/**
 * Gives the element the height that is left on the screen below its top edge, so that the page itself never makes the shell scroll
 * (only areas inside the page scroll). The height is the smaller of the window height and the bottom edge of the shell container.
 * It is measured again on resize / orientation change, when the shell container or the body changes size and when one of the `triggers` changes.
 * The shell keeps module windows alive while they are hidden: then the listeners are detached and the element is not measured (it has no position).
 */
export function useFitToViewport(target: Ref<HTMLElement | null>, enabled: () => boolean = () => true, triggers: WatchSource[] = [], bottomGap = BOTTOM_GAP_PX) {
  let observer: ResizeObserver | undefined;
  let observedContainer: Element | null | undefined;
  let attached = false;

  function update() {
    const element = target.value;
    // A detached or hidden element (kept alive by the shell) has no usable position.
    if (element === null || !element.isConnected) {
      return;
    }
    if (!enabled()) {
      element.style.height = '';
      return;
    }
    if (element.getClientRects().length === 0) {
      return;
    }
    const container = document.querySelector(SHELL_CONTAINER_SELECTOR);
    const bottom = container === null ? window.innerHeight : Math.min(window.innerHeight, container.getBoundingClientRect().bottom);
    const height = Math.max(0, Math.floor(bottom - element.getBoundingClientRect().top - bottomGap));
    element.style.height = `${height}px`;
  }

  function observe() {
    const container = document.querySelector(SHELL_CONTAINER_SELECTOR);
    if (observer === undefined || container === observedContainer) {
      return;
    }
    observer.disconnect();
    observedContainer = container;
    observer.observe(document.body);
    if (container !== null) {
      observer.observe(container);
    }
  }

  function refresh() {
    if (attached) {
      observe();
      update();
    }
  }

  function attach() {
    if (attached) {
      return;
    }
    attached = true;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => update());
      observedContainer = undefined;
    }
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    void nextTick(refresh);
  }

  function detach() {
    attached = false;
    window.removeEventListener('resize', update);
    window.removeEventListener('orientationchange', update);
    observer?.disconnect();
    observer = undefined;
  }

  onMounted(attach);
  onActivated(attach);
  onDeactivated(detach);
  onBeforeUnmount(detach);

  watch([() => enabled(), ...triggers], () => void nextTick(refresh));
}
