import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { providePlayback } from '../../src/playback';
import { mountPlugins, silentPlayback } from '../support/app';
import TimelineEditor from '../../src/timeline/TimelineEditor.vue';
import { useEditorStore } from '../../src/slicing/editor-store';
import { createEmptyTrack } from '../../src/project/codec';

afterEach(() => {
  document.body.innerHTML = '';
});
// Registered last, so it runs first: the timeline unmounts before the page is cleared.
enableAutoUnmount(afterEach);

function mountTimeline() {
  const { pinia, plugins } = mountPlugins();
  const editor = useEditorStore(pinia);
  editor.transact('addTrack', (draft) => {
    draft.tracks.push(createEmptyTrack('second', 'Second'));
  });
  const run = vi.fn();
  const Host = defineComponent({
    setup() {
      providePlayback(silentPlayback(editor));
      return () => h(TimelineEditor, { loading: null, onCommand: run });
    },
  });
  const wrapper = mount(Host, { attachTo: document.body, global: { plugins } });
  return { wrapper, editor, run };
}

it('opens the track menu on the right-clicked track and runs the chosen command', async () => {
  const { wrapper, editor, run } = mountTimeline();
  const headers = wrapper.findAll('.track-header');
  expect(headers).toHaveLength(2);
  await headers[1]?.trigger('contextmenu', { clientX: 40, clientY: 30 });
  await flushPromises();
  expect(editor.track.trackId).toBe('second');
  const menu = document.querySelector('[role="menu"][aria-label="Track menu"]');
  expect(menu).not.toBeNull();
  const remove = menu?.querySelector<HTMLButtonElement>('[data-command="remove-track"]');
  expect(remove?.disabled).toBe(false);
  remove?.click();
  await nextTick();
  expect(run).toHaveBeenCalledWith('remove-track');
  expect(document.querySelector('[aria-label="Track menu"]')).toBeNull();
});

it('runs a command of the track menu with its access key', async () => {
  const { wrapper, run } = mountTimeline();
  await wrapper.findAll('.track-header')[1]?.trigger('contextmenu', { clientX: 40, clientY: 30 });
  await flushPromises();
  const remove = document.querySelector('[aria-label="Track menu"] [data-command="remove-track"]');
  expect(remove?.querySelector('u')?.textContent).toBe('v');
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', bubbles: true }));
  await nextTick();
  expect(run).toHaveBeenCalledWith('remove-track');
  expect(document.querySelector('[aria-label="Track menu"]')).toBeNull();
});

it('closes the track menu with Escape without running a command', async () => {
  const { wrapper, run } = mountTimeline();
  await wrapper.findAll('.track-header')[0]?.trigger('contextmenu', { clientX: 10, clientY: 10 });
  await flushPromises();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  await nextTick();
  expect(document.querySelector('[aria-label="Track menu"]')).toBeNull();
  expect(run).not.toHaveBeenCalled();
});

it('collapses a track row to its name line in one undoable edit', async () => {
  const { wrapper, editor } = mountTimeline();
  const header = () => wrapper.findAll('.track-header')[1];
  await header()?.get('.track-collapse').trigger('click');
  expect(editor.document.tracks[1]?.collapsed).toBe(true);
  expect(header()?.get('.track-collapse').attributes('aria-pressed')).toBe('true');
  expect(header()?.find('.track-overview-container').exists()).toBe(false);
  expect(wrapper.findAll('.track-header')[0]?.find('.track-overview-container').exists()).toBe(
    true,
  );
  // The arrow does not make the track current.
  expect(editor.track.trackId).not.toBe('second');
  editor.undo();
  await nextTick();
  expect(header()?.find('.track-overview-container').exists()).toBe(true);
});
