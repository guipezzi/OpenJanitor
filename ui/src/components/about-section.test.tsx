import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { AboutSection } from './about-section'
import { aboutInfo, openAbout } from '@/lib/about'

vi.mock('@/lib/about', () => ({
  aboutInfo: vi.fn(),
  openAbout: vi.fn(),
}))

describe('AboutSection', () => {
  beforeEach(() => {
    vi.mocked(aboutInfo).mockReset()
    vi.mocked(openAbout).mockReset()
    vi.mocked(openAbout).mockResolvedValue()
  })

  it('shows the version and license, and opens what it names', async () => {
    vi.mocked(aboutInfo).mockResolvedValue({
      version: '0.1.0',
      license: 'GPL-3.0-or-later',
      mode: 'live',
      notices: true,
    })
    render(<AboutSection active />)

    expect(await screen.findByText('OpenJanitor 0.1.0')).toBeInTheDocument()
    expect(screen.getByText(/GNU General Public License, version 3 or later/)).toBeInTheDocument()
    expect(screen.queryByText('Test mode')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Source code' }))
    fireEvent.click(screen.getByRole('button', { name: 'License' }))
    fireEvent.click(screen.getByRole('button', { name: 'Third-party licenses' }))
    expect(vi.mocked(openAbout).mock.calls).toEqual([['repository'], ['license'], ['notices']])
  })

  it('says when the licenses file only comes with the installed app', async () => {
    vi.mocked(aboutInfo).mockResolvedValue({
      version: '0.0.1',
      license: 'GPL-3.0-or-later',
      mode: 'dry_run',
      notices: false,
    })
    vi.mocked(openAbout).mockRejectedValue('Not here.')
    render(<AboutSection active />)

    expect(await screen.findByText('Test mode')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Third-party licenses' })).toBeDisabled()
    expect(screen.getByText('The third-party licenses come with the installed app.')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Source code' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Not here.'))
  })
})
