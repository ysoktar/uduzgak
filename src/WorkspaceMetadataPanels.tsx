import { useState } from 'react'

import type { FormEvent } from 'react'

import type { AppProps } from './App'
import type { CustomFieldType, CustomFieldFormulaOperator } from './domain/custom-field'
import type { WorkspaceState } from './domain/workspace'
import { errorMessage } from './workspace-ui-error'

type MetadataActions = Pick<AppProps,
  | 'onAddCustomFieldOption'
  | 'onChangeCustomFieldType'
  | 'onConfigureCustomFieldFormula'
  | 'onCreateArea'
  | 'onCreateCustomField'
  | 'onCreatePerson'
  | 'onCreateTag'
  | 'onDeleteArea'
  | 'onDeleteCustomField'
  | 'onDeleteCustomFieldOption'
  | 'onDeletePerson'
  | 'onDeleteTag'
  | 'onMoveArea'
  | 'onRenameArea'
  | 'onRenameCustomField'
  | 'onRenameCustomFieldOption'
  | 'onRenamePerson'
  | 'onRenameTag'
>

interface WorkspaceMetadataPanelsProps extends MetadataActions {
  areas: NonNullable<WorkspaceState['areas']>
  activeProjects: NonNullable<WorkspaceState['projects']>
  customFields: NonNullable<WorkspaceState['customFields']>
  people: NonNullable<WorkspaceState['people']>
  tags: NonNullable<WorkspaceState['tags']>
  setError: (message: string | null) => void
  clearTaskFieldDrafts: (fieldId: string) => void
}

export function WorkspaceMetadataPanels({
  areas,
  activeProjects,
  customFields,
  people,
  tags,
  setError,
  clearTaskFieldDrafts,
  onAddCustomFieldOption,
  onChangeCustomFieldType,
  onConfigureCustomFieldFormula,
  onCreateArea,
  onCreateCustomField,
  onCreatePerson,
  onCreateTag,
  onDeleteArea,
  onDeleteCustomField,
  onDeleteCustomFieldOption,
  onDeletePerson,
  onDeleteTag,
  onMoveArea,
  onRenameArea,
  onRenameCustomField,
  onRenameCustomFieldOption,
  onRenamePerson,
  onRenameTag,
}: WorkspaceMetadataPanelsProps) {
  const [customFieldName, setCustomFieldName] = useState('')
  const [customFieldType, setCustomFieldType] = useState<CustomFieldType>('text')
  const [customFieldTypeMigrations, setCustomFieldTypeMigrations] = useState<
    Record<string, CustomFieldType>
  >({})
  const [customFieldEdits, setCustomFieldEdits] = useState<Record<string, string>>({})
  const [customFieldOptionNames, setCustomFieldOptionNames] = useState<Record<string, string>>({})
  const [customFieldOptionEdits, setCustomFieldOptionEdits] = useState<Record<string, string>>({})
  const [customFieldFormulaLeftOperands, setCustomFieldFormulaLeftOperands] = useState<Record<string, string>>({})
  const [customFieldFormulaOperators, setCustomFieldFormulaOperators] = useState<Record<string, CustomFieldFormulaOperator>>({})
  const [customFieldFormulaRightOperands, setCustomFieldFormulaRightOperands] = useState<Record<string, string>>({})
  const [personName, setPersonName] = useState('')
  const [personEdits, setPersonEdits] = useState<Record<string, string>>({})
  const [tagName, setTagName] = useState('')
  const [tagEdits, setTagEdits] = useState<Record<string, string>>({})
  const [areaName, setAreaName] = useState('')
  const [areaEdits, setAreaEdits] = useState<Record<string, string>>({})

  function submitCustomField(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!onCreateCustomField) {
      return
    }

    try {
      if (onCreateCustomField(customFieldName, customFieldType) === false) {return}
      setCustomFieldName('')
      setError(null)
    } catch (error_) {
      setError(errorMessage(error_))
    }
  }

  function submitPerson(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!onCreatePerson) {
      return
    }

    try {
      if (onCreatePerson(personName) === false) {return}
      setPersonName('')
      setError(null)
    } catch (error_) {
      setError(errorMessage(error_))
    }
  }

  function submitTag(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!onCreateTag) {
      return
    }

    try {
      if (onCreateTag(tagName) === false) {return}
      setTagName('')
      setError(null)
    } catch (error_) {
      setError(errorMessage(error_))
    }
  }

  function submitArea(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!onCreateArea) {
      return
    }

    try {
      if (onCreateArea(areaName) === false) {return}
      setAreaName('')
      setError(null)
    } catch (error_) {
      setError(errorMessage(error_))
    }
  }

  return (
    <>
      {onCreateArea ? (
        <section>
          <h2>Areas</h2>
          <form onSubmit={submitArea}>
            <label htmlFor="area-name">Area name</label>
            <input
              id="area-name"
              value={areaName}
              onChange={(event) => setAreaName(event.target.value)}
            />
            <button type="submit">Add area</button>
          </form>

          {areas.length === 0 ? (
            <p>No areas yet.</p>
          ) : (
            <ul>
              {areas.map((area) => {
                const editedAreaName = areaEdits[area.id] ?? area.name

                return (
                  <li key={area.id}>
                    <span>
                      {area.name} (
                      {
                        activeProjects.filter(
                          (project) => project.areaId === area.id,
                        ).length
                      }{' '}
                      {
                        activeProjects.filter(
                          (project) => project.areaId === area.id,
                        ).length === 1
                          ? 'project'
                          : 'projects'
                      }
                      )
                    </span>
                    {onMoveArea ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onMoveArea(area.id, 'up')}
                        >
                          Move area {area.name} up
                        </button>
                        <button
                          type="button"
                          onClick={() => onMoveArea(area.id, 'down')}
                        >
                          Move area {area.name} down
                        </button>
                      </>
                    ) : null}
                    {onRenameArea ? (
                      <form
                        onSubmit={(event) => {
                          event.preventDefault()

                          try {
                            if (onRenameArea(area.id, editedAreaName) === false) {return}
                            setAreaEdits((current) => {
                              const next = { ...current }
                              delete next[area.id]
                              return next
                            })
                            setError(null)
                          } catch (error_) {
                            setError(errorMessage(error_))
                          }
                        }}
                      >
                        <label htmlFor={`area-edit-${area.id}`}>
                          Name for area {area.name}
                        </label>
                        <input
                          id={`area-edit-${area.id}`}
                          value={editedAreaName}
                          onChange={(event) =>
                            setAreaEdits((current) => ({
                              ...current,
                              [area.id]: event.target.value,
                            }))
                          }
                        />
                        <button type="submit">
                          Save area name for {area.name}
                        </button>
                      </form>
                    ) : null}
                    {onDeleteArea ? (
                      <button
                        type="button"
                        onClick={() => onDeleteArea(area.id)}
                      >
                        Delete area {area.name}
                      </button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      ) : null}

      {onCreateCustomField ? (
        <section>
          <h2>Custom fields</h2>
          <form onSubmit={submitCustomField}>
            <label htmlFor="custom-field-name">Custom field name</label>
            <input
              id="custom-field-name"
              value={customFieldName}
              onChange={(event) =>
                setCustomFieldName(event.target.value)
              }
            />
            <label htmlFor="custom-field-type">Custom field type</label>
            <select
              id="custom-field-type"
              value={customFieldType}
              onChange={(event) =>
                setCustomFieldType(
                  event.target.value as CustomFieldType,
                )
              }
            >
              <option value="text">Text</option>
              <option value="number">Number</option>
              <option value="checkbox">Checkbox</option>
              <option value="select">Select</option>
              <option value="date">Date</option>
              <option value="formula">Formula</option>
            </select>
            <button type="submit">Add custom field</button>
          </form>

          {customFields.length === 0 ? (
            <p>No custom fields yet.</p>
          ) : (
            <ul>
              {customFields.map((field) => {
                const editedName =
                  customFieldEdits[field.id] ?? field.name

                return (
                  <li key={field.id}>
                    <span>
                      {field.name} ({field.type})
                    </span>
                    {onRenameCustomField ? (
                      <form
                        onSubmit={(event) => {
                          event.preventDefault()

                          try {
                            if (onRenameCustomField(field.id, editedName) === false) {return}
                            setCustomFieldEdits((current) => {
                              const next = { ...current }
                              delete next[field.id]
                              return next
                            })
                            setError(null)
                          } catch (error_) {
                            setError(errorMessage(error_))
                          }
                        }}
                      >
                        <label htmlFor={`custom-field-edit-${field.id}`}>
                          Name for custom field {field.name}
                        </label>
                        <input
                          id={`custom-field-edit-${field.id}`}
                          value={editedName}
                          onChange={(event) =>
                            setCustomFieldEdits((current) => ({
                              ...current,
                              [field.id]: event.target.value,
                            }))
                          }
                        />
                        <button type="submit">
                          Save custom field name for {field.name}
                        </button>
                      </form>
                    ) : null}
                    {onChangeCustomFieldType ? (
                      <>
                        <label htmlFor={`custom-field-type-migrate-${field.id}`}>
                          Type for custom field {field.name}
                        </label>
                        <select
                          id={`custom-field-type-migrate-${field.id}`}
                          value={customFieldTypeMigrations[field.id] ?? field.type}
                          onChange={(event) =>
                            setCustomFieldTypeMigrations((current) => ({
                              ...current,
                              [field.id]: event.target.value as CustomFieldType,
                            }))
                          }
                        >
                          <option value="text">Text</option>
                          <option value="number">Number</option>
                          <option value="checkbox">Checkbox</option>
                          <option value="select">Select</option>
                          <option value="date">Date</option>
                          <option value="formula">Formula</option>
                        </select>
                        <button
                          type="button"
                          disabled={
                            (customFieldTypeMigrations[field.id] ?? field.type) ===
                            field.type
                          }
                          onClick={() => {
                            const nextType =
                              customFieldTypeMigrations[field.id] ?? field.type

                            if (nextType === field.type) {
                              return
                            }

                            try {
                              if (onChangeCustomFieldType(field.id, nextType) === false) {return}
                              setCustomFieldTypeMigrations((current) => {
                                const next = { ...current }
                                delete next[field.id]
                                return next
                              })
                              setCustomFieldOptionNames((current) => {
                                const next = { ...current }
                                delete next[field.id]
                                return next
                              })
                              setCustomFieldFormulaLeftOperands((current) => {
                                const next = { ...current }
                                delete next[field.id]
                                return next
                              })
                              setCustomFieldFormulaOperators((current) => {
                                const next = { ...current }
                                delete next[field.id]
                                return next
                              })
                              setCustomFieldFormulaRightOperands((current) => {
                                const next = { ...current }
                                delete next[field.id]
                                return next
                              })
                              clearTaskFieldDrafts(field.id)
                              setError(null)
                            } catch (error_) {
                              setError(errorMessage(error_))
                            }
                          }}
                        >
                          Change type for {field.name} and clear Task values
                        </button>
                      </>
                    ) : null}
                    {field.type === 'select' ? (
                      <>
                        {onAddCustomFieldOption ? (
                          <form
                            onSubmit={(event) => {
                              event.preventDefault()

                              try {
                                if (onAddCustomFieldOption(
                                  field.id,
                                  customFieldOptionNames[field.id] ?? '',
                                ) === false) {return}
                                setCustomFieldOptionNames((current) => ({
                                  ...current,
                                  [field.id]: '',
                                }))
                                setError(null)
                              } catch (error_) {
                                setError(errorMessage(error_))
                              }
                            }}
                          >
                            <label
                              htmlFor={`custom-field-option-new-${field.id}`}
                            >
                              Option name for custom field {field.name}
                            </label>
                            <input
                              id={`custom-field-option-new-${field.id}`}
                              value={customFieldOptionNames[field.id] ?? ''}
                              onChange={(event) =>
                                setCustomFieldOptionNames((current) => ({
                                  ...current,
                                  [field.id]: event.target.value,
                                }))
                              }
                            />
                            <button type="submit">
                              Add option to {field.name}
                            </button>
                          </form>
                        ) : null}
                        {(field.options ?? []).length === 0 ? (
                          <p>No options yet.</p>
                        ) : (
                          <ul>
                            {(field.options ?? []).map((option) => {
                              const optionEditKey = `${field.id}:${option.id}`
                              const editedOptionName =
                                customFieldOptionEdits[optionEditKey] ??
                                option.name

                              return (
                                <li key={option.id}>
                                  <span>{option.name}</span>
                                  {onRenameCustomFieldOption ? (
                                    <form
                                      onSubmit={(event) => {
                                        event.preventDefault()

                                        try {
                                          if (onRenameCustomFieldOption(
                                            field.id,
                                            option.id,
                                            editedOptionName,
                                          ) === false) {return}
                                          setCustomFieldOptionEdits(
                                            (current) => {
                                              const next = { ...current }
                                              delete next[optionEditKey]
                                              return next
                                            },
                                          )
                                          setError(null)
                                        } catch (error_) {
                                          setError(errorMessage(error_))
                                        }
                                      }}
                                    >
                                      <label
                                        htmlFor={`custom-field-option-edit-${field.id}-${option.id}`}
                                      >
                                        Name for option {option.name} in custom field {field.name}
                                      </label>
                                      <input
                                        id={`custom-field-option-edit-${field.id}-${option.id}`}
                                        value={editedOptionName}
                                        onChange={(event) =>
                                          setCustomFieldOptionEdits(
                                            (current) => ({
                                              ...current,
                                              [optionEditKey]: event.target.value,
                                            }),
                                          )
                                        }
                                      />
                                      <button type="submit">
                                        Save option name {option.name} in {field.name}
                                      </button>
                                    </form>
                                  ) : null}
                                  {onDeleteCustomFieldOption ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onDeleteCustomFieldOption(
                                          field.id,
                                          option.id,
                                        )
                                      }
                                    >
                                      Delete option {option.name} from {field.name}
                                    </button>
                                  ) : null}
                                </li>
                              )
                            })}
                          </ul>
                        )}
                      </>
                    ) : null}
                    {field.type === 'formula' && onConfigureCustomFieldFormula ? (
                      <>
                        <form
                          onSubmit={(event) => {
                            event.preventDefault()

                            const leftFieldId =
                              customFieldFormulaLeftOperands[field.id] ??
                              field.formula?.leftFieldId ??
                              ''
                            const operator =
                              customFieldFormulaOperators[field.id] ??
                              field.formula?.operator ??
                              '+'
                            const rightFieldId =
                              customFieldFormulaRightOperands[field.id] ??
                              field.formula?.rightFieldId ??
                              ''

                            try {
                              if (onConfigureCustomFieldFormula(field.id, {
                                leftFieldId,
                                operator,
                                rightFieldId,
                              }) === false) {return}
                              setError(null)
                            } catch (error_) {
                              setError(errorMessage(error_))
                            }
                          }}
                        >
                          <label htmlFor={`formula-left-${field.id}`}>
                            Left operand for formula {field.name}
                          </label>
                          <select
                            id={`formula-left-${field.id}`}
                            value={
                              customFieldFormulaLeftOperands[field.id] ??
                              field.formula?.leftFieldId ??
                              ''
                            }
                            onChange={(event) =>
                              setCustomFieldFormulaLeftOperands((current) => ({
                                ...current,
                                [field.id]: event.target.value,
                              }))
                            }
                          >
                            <option value="">Choose field</option>
                            {customFields
                              .filter(
                                (candidate) =>
                                  candidate.id !== field.id &&
                                  (candidate.type === 'number' ||
                                    candidate.type === 'formula'),
                              )
                              .map((candidate) => (
                                <option key={candidate.id} value={candidate.id}>
                                  {candidate.name}
                                </option>
                              ))}
                          </select>
                          <label htmlFor={`formula-operator-${field.id}`}>
                            Operator for formula {field.name}
                          </label>
                          <select
                            id={`formula-operator-${field.id}`}
                            value={
                              customFieldFormulaOperators[field.id] ??
                              field.formula?.operator ??
                              '+'
                            }
                            onChange={(event) =>
                              setCustomFieldFormulaOperators((current) => ({
                                ...current,
                                [field.id]: event.target.value as CustomFieldFormulaOperator,
                              }))
                            }
                          >
                            <option value="+">+</option>
                            <option value="-">-</option>
                            <option value="*">*</option>
                            <option value="/">/</option>
                          </select>
                          <label htmlFor={`formula-right-${field.id}`}>
                            Right operand for formula {field.name}
                          </label>
                          <select
                            id={`formula-right-${field.id}`}
                            value={
                              customFieldFormulaRightOperands[field.id] ??
                              field.formula?.rightFieldId ??
                              ''
                            }
                            onChange={(event) =>
                              setCustomFieldFormulaRightOperands((current) => ({
                                ...current,
                                [field.id]: event.target.value,
                              }))
                            }
                          >
                            <option value="">Choose field</option>
                            {customFields
                              .filter(
                                (candidate) =>
                                  candidate.id !== field.id &&
                                  (candidate.type === 'number' ||
                                    candidate.type === 'formula'),
                              )
                              .map((candidate) => (
                                <option key={candidate.id} value={candidate.id}>
                                  {candidate.name}
                                </option>
                              ))}
                          </select>
                          <button type="submit">
                            Configure formula {field.name}
                          </button>
                        </form>
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              if (onConfigureCustomFieldFormula(field.id, null) === false) {return}
                              setCustomFieldFormulaLeftOperands((current) => {
                                const next = { ...current }
                                delete next[field.id]
                                return next
                              })
                              setCustomFieldFormulaOperators((current) => {
                                const next = { ...current }
                                delete next[field.id]
                                return next
                              })
                              setCustomFieldFormulaRightOperands((current) => {
                                const next = { ...current }
                                delete next[field.id]
                                return next
                              })
                              setError(null)
                            } catch (error_) {
                              setError(errorMessage(error_))
                            }
                          }}
                        >
                          Clear formula {field.name}
                        </button>
                      </>
                    ) : null}
                    {onDeleteCustomField ? (
                      <button
                        type="button"
                        onClick={() => onDeleteCustomField(field.id)}
                      >
                        Delete custom field {field.name}
                      </button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      ) : null}

      {onCreatePerson ? (
        <section>
          <h2>People</h2>
          <form onSubmit={submitPerson}>
            <label htmlFor="person-name">Person name</label>
            <input
              id="person-name"
              value={personName}
              onChange={(event) => setPersonName(event.target.value)}
            />
            <button type="submit">Add person</button>
          </form>

          {people.length === 0 ? (
            <p>No people yet.</p>
          ) : (
            <ul>
              {people.map((person) => {
                const editedPersonName =
                  personEdits[person.id] ?? person.name

                return (
                  <li key={person.id}>
                    <span>{person.name}</span>
                    {onRenamePerson ? (
                      <form
                        onSubmit={(event) => {
                          event.preventDefault()

                          try {
                            if (onRenamePerson(person.id, editedPersonName) === false) {return}
                            setPersonEdits((current) => {
                              const next = { ...current }
                              delete next[person.id]
                              return next
                            })
                            setError(null)
                          } catch (error_) {
                            setError(errorMessage(error_))
                          }
                        }}
                      >
                        <label htmlFor={`person-edit-${person.id}`}>
                          Name for person {person.name}
                        </label>
                        <input
                          id={`person-edit-${person.id}`}
                          value={editedPersonName}
                          onChange={(event) =>
                            setPersonEdits((current) => ({
                              ...current,
                              [person.id]: event.target.value,
                            }))
                          }
                        />
                        <button type="submit">
                          Save person name for {person.name}
                        </button>
                      </form>
                    ) : null}
                    {onDeletePerson ? (
                      <button
                        type="button"
                        onClick={() => onDeletePerson(person.id)}
                      >
                        Delete person {person.name}
                      </button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      ) : null}

      {onCreateTag ? (
        <section>
          <h2>Tags</h2>
          <form onSubmit={submitTag}>
            <label htmlFor="tag-name">Tag name</label>
            <input
              id="tag-name"
              value={tagName}
              onChange={(event) => setTagName(event.target.value)}
            />
            <button type="submit">Add tag</button>
          </form>

          {tags.length === 0 ? (
            <p>No tags yet.</p>
          ) : (
            <ul>
              {tags.map((tag) => {
                const editedTagName = tagEdits[tag.id] ?? tag.name

                return (
                  <li key={tag.id}>
                    <span>{tag.name}</span>
                    {onRenameTag ? (
                      <form
                        onSubmit={(event) => {
                          event.preventDefault()

                          try {
                            if (onRenameTag(tag.id, editedTagName) === false) {return}
                            setTagEdits((current) => {
                              const next = { ...current }
                              delete next[tag.id]
                              return next
                            })
                            setError(null)
                          } catch (error_) {
                            setError(errorMessage(error_))
                          }
                        }}
                      >
                        <label htmlFor={`tag-edit-${tag.id}`}>
                          Name for tag {tag.name}
                        </label>
                        <input
                          id={`tag-edit-${tag.id}`}
                          value={editedTagName}
                          onChange={(event) =>
                            setTagEdits((current) => ({
                              ...current,
                              [tag.id]: event.target.value,
                            }))
                          }
                        />
                        <button type="submit">
                          Save tag name for {tag.name}
                        </button>
                      </form>
                    ) : null}
                    {onDeleteTag ? (
                      <button
                        type="button"
                        onClick={() => onDeleteTag(tag.id)}
                      >
                        Delete tag {tag.name}
                      </button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      ) : null}
    </>
  )
}
