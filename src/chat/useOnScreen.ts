import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';

/**
 * Whether somebody can see the element: the WebApplication keeps a window mounted (display: none) while another one is in front of it, and
 * the browser tab may be in the background.
 */
export function useOnScreen(element: Ref<HTMLElement | null>) {
  const inView = ref(false);
  const tabVisible = ref(document.visibilityState === 'visible');
  let observer: IntersectionObserver | undefined;

  const onVisibility = () => {
    tabVisible.value = document.visibilityState === 'visible';
  };

  onMounted(() => {
    document.addEventListener('visibilitychange', onVisibility);
    if (element.value !== null) {
      observer = new IntersectionObserver((entries) => {
        inView.value = entries[entries.length - 1].isIntersecting;
      });
      observer.observe(element.value);
    }
  });

  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibility);
    observer?.disconnect();
  });

  return { inView, tabVisible };
}
