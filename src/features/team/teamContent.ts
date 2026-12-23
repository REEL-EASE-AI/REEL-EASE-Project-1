import andrew from '../../assets/team/andrew.jpeg'
import ayinde from '../../assets/team/ayinde.jpeg'
import daniel from '../../assets/team/daniel.jpeg'
import ephraim from '../../assets/team/ephraim.jpeg'
import sandra from '../../assets/team/sandra.jpeg'

/**
 * The cards on the Our team page, one entry each: a person, with a name, a role and a `photo` imported from src/assets/team. Say nothing
 * about a person that they or the owner have not said: a card has no `about` line unless they gave one. A card with no photo shows the
 * Taskflo mark in its place.
 */
export interface Member {
  id: string
  /** What the card is called, in large letters. */
  name: string
  /** One short line under the name. */
  role: string
  /** Their picture, shown at the top of the card. */
  photo?: string
  /** A sentence about them, at the foot of the card. A card without one shows none, and its picture takes the room. */
  about?: string
}

export const TEAM: Member[] = [
  {
    id: 'daniel',
    name: 'Enebeli Daniel <Mandani>',
    role: 'Team Frontend Dev',
    photo: daniel,
  },
  {
    id: 'andrew',
    name: 'Andrew Chemirmir',
    role: 'Team Frontend Dev',
    photo: andrew,
  },
  {
    id: 'sandra',
    name: 'Sandra',
    role: 'Team Lead',
    photo: sandra,
  },
  {
    id: 'ephraim',
    name: 'Ephraim Uzoma',
    role: 'Team Backend Dev',
    photo: ephraim,
  },
  {
    id: 'ayinde',
    name: 'Ayinde Lawal',
    role: 'Team Backend Dev',
    photo: ayinde,
  },
]
