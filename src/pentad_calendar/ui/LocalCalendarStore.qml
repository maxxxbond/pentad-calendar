import QtQuick
import "logic/organizer.mjs" as Org
import "logic/calendar-storage.mjs" as Storage
QtObject {
    id: cfg
    required property var platformBridge
    readonly property bool preview: false
    property int serial: 0
    property var documentStates: ({organizer:{kind:"loading"}})
    property var documents: ({interface:{firstDayOfWeek:"auto"},organizer:Org.DEFAULT_ORGANIZER})
    property var revisions: ({organizer:""})
    signal documentChanged(string name)
    signal commandFinished(string requestId,var result)
    function reload(name) {
        const r=JSON.parse(platformBridge.load())
        if (!r.ok) { documentStates={organizer:{kind:"invalid"}}; return }
        const parsed=Storage.parseDocument("organizer",JSON.stringify(r.doc === null ? Org.DEFAULT_ORGANIZER : r.doc))
        if(!parsed.ok){documentStates={organizer:{kind:"invalid"}}; return}
        const doc=parsed.value
        revisions={organizer:r.revision}
        documents={interface:{firstDayOfWeek:"auto"},organizer:doc}
        documentStates={organizer:{kind:"ready"}}
        documentChanged("organizer")
    }
    function save(name,value,expected) {
        const id="store-"+ ++serial
        Qt.callLater(function() {
            let r={ok:false,reason:"invalid"}
            if (name==="organizer" && documentStates.organizer.kind==="ready") {
                try { r=JSON.parse(platformBridge.commit(expected || "",JSON.stringify(Org.parseOrganizer(value)))) } catch(e) {}
            }
            if(r.ok) {
                revisions={organizer:r.revision}
                documents={interface:documents.interface,organizer:value}
            }
            commandFinished(id,r)
            if(r.ok) documentChanged(name)
        })
        return id
    }
    Component.onCompleted: reload("organizer")
}
