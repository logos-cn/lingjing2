import { defineStore } from 'pinia'

import * as novelApi from '../api/novels'
import type { Character } from '../types/models'

export const useCharacterStore = defineStore('character', {
  state: () => ({
    characters: [] as Character[],
    relationships: [] as Array<{ id: string; name: string; relationships: Character['relationships'] }>,
  }),
  actions: {
    async fetch(novelId: string) {
      this.characters = await novelApi.listCharacters(novelId)
      return this.characters
    },
    async fetchRelationships(novelId: string) {
      this.relationships = await novelApi.fetchRelationships(novelId)
      return this.relationships
    },
    async create(novelId: string, payload: Partial<Character> & { name: string }) {
      const item = await novelApi.createCharacter(novelId, payload)
      await this.fetch(novelId)
      return item
    },
    async update(novelId: string, characterId: string, payload: Partial<Character>) {
      const item = await novelApi.updateCharacter(novelId, characterId, payload)
      await this.fetch(novelId)
      return item
    },
    async remove(novelId: string, characterId: string) {
      await novelApi.deleteCharacter(novelId, characterId)
      await this.fetch(novelId)
    },
    async confirm(novelId: string, characterId: string) {
      const item = await novelApi.confirmCharacter(novelId, characterId)
      await this.fetch(novelId)
      return item
    },
  },
})
