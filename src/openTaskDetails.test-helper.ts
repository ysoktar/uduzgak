import { fireEvent, screen } from '@testing-library/react'

export function openTaskDetails(title: string) {
  fireEvent.click(screen.getByRole('button', { name: `Open details for ${title}` }))
}

export function openTaskActions(title: string) {
  const button = screen.getByRole('button', { name: `Task actions for ${title}` })
  if (button.getAttribute('aria-expanded') !== 'true') {fireEvent.click(button)}
}
