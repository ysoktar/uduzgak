import { fireEvent, screen } from '@testing-library/react'

export function openTaskDetails(title: string) {
  fireEvent.click(screen.getByRole('button', { name: `Open details for ${title}` }))
}
