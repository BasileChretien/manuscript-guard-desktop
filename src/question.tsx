import type { ReactNode } from "react";
import { Button } from "react-aria-components/Button";
import { Dialog } from "react-aria-components/Dialog";
import { Heading } from "react-aria-components/Heading";
import { Modal, ModalOverlay } from "react-aria-components/Modal";

interface Given {
  title: ReactNode;
  open: boolean;
  /** Closed without an answer, it is a no. */
  answer: (yes: boolean) => void;
  yes: string;
  no: string;
  children: ReactNode;
}

/** A question over the screen. The focus comes on the no. */
export function Question({ title, open, answer, yes, no, children }: Given) {
  return (
    <ModalOverlay className="veil" isOpen={open} onOpenChange={(now) => !now && answer(false)}>
      <Modal className="modal">
        <Dialog role="alertdialog" className="card">
          <Heading slot="title" level={2}>
            {title}
          </Heading>
          {children}
          <div className="buttons">
            <Button className="quiet-button" autoFocus onPress={() => answer(false)}>
              {no}
            </Button>
            <Button className="main-button" onPress={() => answer(true)}>
              {yes}
            </Button>
          </div>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
