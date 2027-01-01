// SPDX-FileCopyrightText: 2026 geek-old-bai
// SPDX-License-Identifier: MIT
// https://github.com/geek-old-bai/dsh-xiaozhi-client

/** Presentation only. A transcript is never a tool invocation or proof of success. */
const titles: Record<string, string> = {
  dsh_task_report: '查询任务状态',
  dsh_status: '查询任务状态',
  dsh_result: '查看任务结果',
  dsh_chat: '发送任务',
  dsh_steer: '补充任务要求',
  dsh_cancel: '请求停止任务',
  dsh_route: '识别任务意图',
  'self.get_device_status': '查询设备状态',
}
export const toolLabels = {
  查询任务状态: [
    'Check task status',
    'タスクの状況を確認',
    'Consultar tareas',
    'État des tâches',
    'Aufgabenstatus prüfen',
    'Статус задач',
    'Consultar tarefas',
    '작업 상태 확인',
  ],
  查看任务结果: [
    'View result',
    '結果を見る',
    'Ver resultado',
    'Voir le résultat',
    'Ergebnis anzeigen',
    'Результат',
    'Ver resultado',
    '결과 보기',
  ],
  发送任务: [
    'Submit task',
    'タスクを送信',
    'Enviar tarea',
    'Envoyer la tâche',
    'Aufgabe senden',
    'Отправить задачу',
    'Enviar tarefa',
    '작업 전송',
  ],
  补充任务要求: [
    'Update task',
    'タスクを更新',
    'Actualizar tarea',
    'Modifier la tâche',
    'Aufgabe ändern',
    'Изменить задачу',
    'Atualizar tarefa',
    '작업 수정',
  ],
  请求停止任务: [
    'Request task stop',
    '停止を依頼',
    'Solicitar detener tarea',
    'Demander l’arrêt',
    'Stopp anfordern',
    'Запрос остановки',
    'Solicitar parada',
    '중지 요청',
  ],
  识别任务意图: [
    'Identify request',
    '意図を判定',
    'Identificar solicitud',
    'Identifier la demande',
    'Anfrage erkennen',
    'Определить запрос',
    'Identificar pedido',
    '요청 파악',
  ],
  查询设备状态: [
    'Check device status',
    '端末の状態を確認',
    'Estado del dispositivo',
    'État de l’appareil',
    'Gerätestatus',
    'Состояние устройства',
    'Estado do dispositivo',
    '기기 상태 확인',
  ],
  工具调用: [
    'Tool call',
    'ツール呼び出し',
    'Herramienta',
    'Appel d’outil',
    'Werkzeugaufruf',
    'Вызов инструмента',
    'Ferramenta',
    '도구 호출',
  ],
}
export function splitCaption(raw: string, streaming = false) {
  let body = raw
  const tools = new Set<string>()
  // Only a protocol prefix, never percentages in prose, quoted examples or arguments.
  while (body.length) {
    const match = /^\s*[%％]\s*([a-z][\w-]{0,47}?[_.-][\w.-]{0,46}?[\w-])\s*(?:\.{3,}|…+|。{3,})\s*/i.exec(
      body,
    )
    if (!match) break
    tools.add(match[1])
    body = body.slice(match[0].length)
  }
  if (streaming && /^\s*[%％]\s*(?:[a-z][\w.-]{0,95})?\s*$/i.test(body)) body = ''
  const names = [...tools]
  const label =
    names.length === 1 && Object.hasOwn(titles, names[0]) ? titles[names[0]] : names.length ? '工具调用' : ''
  return { names, label, body }
}
type Localize = (source: string, extra: typeof toolLabels) => string
export function renderCaption(row: Element, raw: string, streaming: boolean, t: Localize) {
  const p = row.querySelector('p')!
  const { names, label, body } = splitCaption(raw, streaming)
  let detail = row.querySelector<HTMLDetailsElement>('details[data-xz-tools]')
  if (!label) {
    detail?.remove()
    p.style.removeProperty('order')
  } else {
    if (!detail) {
      detail = document.createElement('details')
      detail.dataset.xzTools = ''
      detail.style.cssText = 'max-width:100%;margin:3px 0 5px;font-size:12px;color:var(--sub,inherit)'
      const summary = document.createElement('summary')
      summary.style.cssText =
        'display:flex;align-items:center;gap:6px;cursor:pointer;list-style:none;padding:4px 9px;border-radius:9px;background:color-mix(in srgb,currentColor 6%,transparent);line-height:1.6'
      summary.innerHTML =
        '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h7M6 8h7M6 13h7M1 3l1 1 2-2M1 8l1 1 2-2M1 13h2"/></svg><span></span><svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor"><path d="m3 4 3 3 3-3"/></svg>'
      const code = document.createElement('code')
      code.style.cssText =
        'display:block;white-space:pre-wrap;overflow-wrap:anywhere;padding:5px 10px;user-select:text'
      detail.append(summary, code)
      detail.ontoggle = () => {
        ;(summary.lastElementChild as SVGElement).style.transform = detail!.open ? 'rotate(180deg)' : ''
      }
      p.style.order = '1'
      row.append(detail)
    }
    const name = detail.querySelector('span')!
    const title = t(label, toolLabels) + (names.length > 1 ? ' · ' + names.length : '')
    if (name.textContent !== title) name.textContent = title
    const code = detail.querySelector('code')!
    if (code.textContent !== names.join('\n')) code.textContent = names.join('\n')
  }
  p.hidden = !body
  if (p.textContent !== body) p.textContent = body
}
