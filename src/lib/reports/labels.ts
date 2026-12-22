// Report names and titles, free of server code so the app shell can title
// a report page in the phone header.
export type ReportName = 'pipeline' | 'winloss' | 'margin' | 'activity' | 'followup' | 'spares'

export const REPORT_NAMES: ReportName[] = ['pipeline', 'winloss', 'margin', 'activity', 'followup', 'spares']

export const REPORT_LABEL: Record<ReportName, string> = {
  pipeline: 'Pipeline',
  winloss: 'Win / loss',
  margin: 'Margin',
  activity: 'Activity',
  followup: 'Follow-up compliance',
  spares: 'Spare-part revenue',
}
