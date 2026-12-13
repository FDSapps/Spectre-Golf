"use client";

import { createContext, useContext, useRef, type RefObject } from "react";
import {
  AttachmentSelector,
  ContextMenuButton,
  DefaultAttachmentSelectorComponents,
  defaultAttachmentSelectorActionSet,
  useAttachmentManagerState,
  useComponentContextIcons,
  useContextMenuContext,
  useMessageComposerController,
} from "stream-chat-react";

// The chat's "+" menu, with "Photo or video" first. That item opens the
// phone's photo library (with the camera offered too), not the Files app.
// "File" stays for documents such as PDFs.

export const AttachLabels = createContext({ photoVideo: "Photo or video" });
const PhotoInput = createContext<RefObject<HTMLInputElement | null> | null>(null);

function PhotoVideoButton() {
  const input = useContext(PhotoInput);
  const { photoVideo } = useContext(AttachLabels);
  const { closeMenu } = useContextMenuContext();
  const { hasAvailableUploadSlots } = useAttachmentManagerState();
  const { IconImage } = useComponentContextIcons();
  return (
    <ContextMenuButton
      className="str-chat__attachment-selector-actions-menu__button"
      disabled={!hasAvailableUploadSlots}
      Icon={IconImage}
      onClick={() => {
        input?.current?.click();
        closeMenu();
      }}
    >
      {photoVideo}
    </ContextMenuButton>
  );
}

const ACTIONS = [
  { type: "uploadFile", ActionButton: PhotoVideoButton },
  { type: "uploadDocument", ActionButton: DefaultAttachmentSelectorComponents.File },
  ...defaultAttachmentSelectorActionSet.filter((a) => a.type !== "uploadFile"),
];

export function CrewAttachmentSelector() {
  const ref = useRef<HTMLInputElement>(null);
  const composer = useMessageComposerController();
  return (
    <PhotoInput.Provider value={ref}>
      {/* Lives outside the menu so it survives the menu closing while the picker is open. */}
      <input
        ref={ref}
        type="file"
        accept="image/*,video/*"
        multiple
        className="str-chat__file-input"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) composer.attachmentManager.uploadFiles(files);
        }}
      />
      <AttachmentSelector attachmentSelectorActionSet={ACTIONS} />
    </PhotoInput.Provider>
  );
}
