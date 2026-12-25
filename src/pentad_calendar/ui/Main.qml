import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Dialogs
import QtQuick.Layouts
import "features/calendar"
import "components"
import "services"
import "theme"
import "logic/focus-session.mjs" as F
import "logic/organizer.mjs" as Org
import "logic/calendars.mjs" as Alarms
ApplicationWindow {
    id: win
    required property var platformBridge
    property string initialDay: ""
    visible: true
    width: 1100; height: 700; minimumWidth:420; minimumHeight:400
    title: t("Pentad Calendar")
    color: Theme.tokens.surface
    property date now: new Date()
    property var waiters: ({})
    property var focusSession: F.idleSession()
    property string status: ""
    property var alarmFired: []
    property double lastCheck: Date.now()-1000
    function applyScheme() {
        Theme.resolve({appearance:Application.styleHints.colorScheme === Qt.ColorScheme.Light?"light":"dark",accent:"#869677",fontFamily:"Geist",reducedMotion:false})
    }
    Component.onCompleted: applyScheme()
    Connections {target:Application.styleHints; function onColorSchemeChanged() {win.applyScheme()}}
    readonly property var reminderPlan: Alarms.localReminderPlan(org.document.localEvents,Org.dayKey(now))
    function t(source,params) {
        return platformBridge.label(source).replace(/\{(\w+)\}/g,(m,k)=>params && params[k]!==undefined?String(params[k]):m)
    }
    function advance() {
        const ts=Date.now(); now=new Date(ts)
        const next=F.advance(focusSession,ts)
        if(next.ended) {status=t(next.ended==="focus"?"Focus session done":"Break is over"); platformBridge.alert(t("Pentad Calendar"),status)}
        if(next.session!==focusSession)focusSession=next.session
        for(const m of Alarms.dueReminders(reminderPlan.moments,lastCheck,ts,alarmFired)) {
            alarmFired=alarmFired.concat([m.key]).slice(-512)
            status=m.title
            platformBridge.alert(m.title, Alarms.reminderBody(m,ts,t))
        }
        lastCheck=ts
    }
    Timer { interval:win.focusSession.phase==="idle"?15000:1000; repeat:true; running:true; onTriggered:win.advance() }
    LocalCalendarStore {id:cfg;platformBridge:win.platformBridge}
    Organizer {
        id:org; objectName:"calendar-organizer"; config:cfg;calendarAppOpen:true; calendarAppDay:win.initialDay
        onCalendarAppOpenChanged:if(!calendarAppOpen)win.close()
    }
    function addFile(url) {
        const meta=JSON.parse(platformBridge.openFile(url))
        if(!meta.id){status=t("Could not open this iCalendar file."); return}
        const source={id:meta.id,label:meta.label,color:Alarms.palette[org.calendarSources.length%Alarms.palette.length],
            read:(range,cancel)=>new Promise((resolve,reject)=>{
                const id=platformBridge.readFileRange(meta.id,range.start.toISOString(),range.end.toISOString())
                waiters[id]={resolve,reject}
                cancel.onCancel(()=>{delete waiters[id];reject(new Error("cancelled"))})
            })}
        org.calendarSources=org.calendarSources.concat([source])
    }
    Connections {
        target:win.platformBridge
        function onSourceRead(id,raw){
            const entry=win.waiters[id];if(!entry)return
            delete win.waiters[id];const r=JSON.parse(raw)
            if(r.ok)entry.resolve(r.events);else entry.reject(new Error("read"))
        }
    }
    function focusAction() {
        win.focusSession=win.focusSession.phase==="idle"?F.startFocus(25,5,Date.now()):F.idleSession()
        win.now=new Date()
    }
    FileDialog {id:fileDialog;title:win.t("Open .ics file…");nameFilters:["iCalendar (*.ics)"];onAccepted:win.addFile(selectedFile)}
    ColumnLayout {
        anchors.fill:parent;spacing:0
        CalendarWorkspace {
            id:ws;Layout.fillHeight:true;Layout.fillWidth:true;focus:true
            organizer:org;locale:Qt.locale();today:win.now;translate:(s,p)=>win.t(s,p)
            focusLabel:win.focusSession.phase==="idle"?win.t("Start focus · 25 min"):win.t("Stop")+" · "+F.clock(F.remainingSeconds(win.focusSession,win.now.getTime()))
            onFocusRequested:win.focusAction();onOpenSourceRequested:fileDialog.open()
        }
        PentadButton {
            Layout.fillWidth:true;visible:win.status!=="" || org.persistenceDisabled
            text:org.persistenceDisabled?win.t("Calendar data could not be opened. Editing is disabled."):win.status
            onClicked:win.status=""; variant:"quiet"
        }
    }
    onClosing: close=>{if(!ws.allowWindowClose())close.accepted=false}
}
