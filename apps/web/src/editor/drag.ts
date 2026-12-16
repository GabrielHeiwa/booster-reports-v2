import type { BlockType } from '@booster/core';

type Dragged = { move: string } | { create: BlockType };

/** O bloco que está sendo arrastado. O navegador só deixa ler o conteúdo na hora de soltar. */
export const drag: { current: Dragged | null } = { current: null };

export function startDrag(event: React.DragEvent, dragged: Dragged): void {
  drag.current = dragged;
  event.dataTransfer.setData('text/plain', 'bloco');
  event.dataTransfer.effectAllowed = 'copyMove';
}

export const isFile = (event: React.DragEvent): boolean => event.dataTransfer.types.includes('Files');
