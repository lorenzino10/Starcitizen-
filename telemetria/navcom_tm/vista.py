"""Converte un frame protobuf del gioco nella VISTA di NAVCOM: un dizionario JSON semplice,
con nomi italiani e solo i campi che servono. La pagina web legge solo questo formato, cosi'
un cambio dei .proto a una patch si sistema qui, in un posto solo."""
from __future__ import annotations

from . import _GEN  # noqa: F401  (mette gen/ nel path)
from sc.game.telemetry.v1 import types_pb2 as T

_GIOCO = {T.GAME_STATE_FRONT_END: "menu", T.GAME_STATE_LOADING: "caricamento", T.GAME_STATE_IN_GAME: "in_gioco"}
_QT = {T.QUANTUM_TRAVEL_STATE_OFF: "spento", T.QUANTUM_TRAVEL_STATE_IDLE: "pronto",
       T.QUANTUM_TRAVEL_STATE_ALIGNING: "allineamento", T.QUANTUM_TRAVEL_STATE_TRAVELING: "in_viaggio",
       T.QUANTUM_TRAVEL_STATE_COOLDOWN: "raffreddamento"}
_LOCO = {T.ACTOR_LOCOMOTION_STATE_ON_FOOT: "a_piedi", T.ACTOR_LOCOMOTION_STATE_EVA: "eva", T.ACTOR_LOCOMOTION_STATE_SEATED: "seduto"}
_RUOLO = {T.ACTOR_CREW_ROLE_PILOT: "pilota", T.ACTOR_CREW_ROLE_GUNNER: "artigliere", T.ACTOR_CREW_ROLE_CREW: "equipaggio"}
_MODO = {T.VEHICLE_MASTER_MODE_NAVIGATION: "NAV", T.VEHICLE_MASTER_MODE_SCM: "SCM", T.VEHICLE_MASTER_MODE_STEALTH: "STEALTH"}
_DEPLOY = {T.VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED: "su", T.VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYING: "scende",
           T.VEHICLE_COMPONENT_DEPLOYMENT_STATE_DEPLOYED: "giu", T.VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTING: "sale"}
_SPIA = {T.VehicleAnnunciator.ANNUNCIATOR_STATE_NOMINAL: "ok", T.VehicleAnnunciator.ANNUNCIATOR_STATE_OFF: "spenta",
         T.VehicleAnnunciator.ANNUNCIATOR_STATE_MINOR_FLASHING: "minore_lampeggia", T.VehicleAnnunciator.ANNUNCIATOR_STATE_MINOR_ON: "minore",
         T.VehicleAnnunciator.ANNUNCIATOR_STATE_MAJOR_FLASHING: "grave_lampeggia", T.VehicleAnnunciator.ANNUNCIATOR_STATE_MAJOR_ON: "grave"}
_OPERATORE = {T.ACTOR_OPERATOR_MODE_INACTIVE: "nessuna", T.ACTOR_OPERATOR_MODE_FLIGHT: "volo", T.ACTOR_OPERATOR_MODE_COMBAT: "armi",
              T.ACTOR_OPERATOR_MODE_TURRET: "torretta", T.ACTOR_OPERATOR_MODE_MISSILE: "missili", T.ACTOR_OPERATOR_MODE_SCANNING: "scansione",
              T.ACTOR_OPERATOR_MODE_MINING: "mining", T.ACTOR_OPERATOR_MODE_QUANTUM_NAVIGATION: "quantum", T.ACTOR_OPERATOR_MODE_REFUEL: "rifornimento",
              T.ACTOR_OPERATOR_MODE_SALVAGE: "salvage"}
_TIPO = {T.VEHICLE_TYPE_SPACESHIP: "astronave", T.VEHICLE_TYPE_GROUND: "veicolo", T.VEHICLE_TYPE_GRAVLEV: "gravlev", T.VEHICLE_TYPE_BOAT: "barca"}
_CM = {T.Countermeasures.COUNTERMEASURE_TYPE_DECOY: "decoy", T.Countermeasures.COUNTERMEASURE_TYPE_NOISE: "noise"}
_EVENTO = {T.GameEvent.GAME_EVENT_TYPE_ACTOR_SPAWN: "spawn", T.GameEvent.GAME_EVENT_TYPE_ACTOR_DEAD: "morto",
           T.GameEvent.GAME_EVENT_TYPE_ACTOR_ENTER_SEAT: "sali_posto", T.GameEvent.GAME_EVENT_TYPE_ACTOR_LEAVE_SEAT: "lasci_posto",
           T.GameEvent.GAME_EVENT_TYPE_ACTOR_RESPAWN: "respawn", T.GameEvent.GAME_EVENT_TYPE_ACTOR_DOWNED: "a_terra"}


def _r(x, n=4):
    return round(float(x), n)


def _opt(msg, campo, f=lambda v: v):
    return f(getattr(msg, campo)) if msg.HasField(campo) else None


def _luogo(l):
    return {"id": l.id, "nome": l.display_name or l.id}


def _gauge(g):
    return [_r(g.current, 3), _r(g.max, 3)]


def _avail(a):
    return bool(a.active)


class Vista:
    """Converte i frame uno dopo l'altro. Tiene l'ultimo dettaglio del contratto tracciato:
    il gioco lo manda solo una volta per revisione."""

    def __init__(self):
        self._contratto_rev = None
        self._contratto = None

    def converti(self, f) -> dict:
        v = {"seq": int(f.header.sequence), "t_gioco": int(f.header.game_time_unix_ms) or None,
             "gioco": _GIOCO.get(f.game.state), "pausa": bool(f.game.menu_open), "modo": f.game.game_mode or None,
             "io": None, "contratto": None, "nave": None, "eventi": [], "debug": None}
        if f.HasField("actor"):
            v["io"] = self._io(f.actor)
            v["contratto"] = self._tracciato(f.actor.state)
        if f.HasField("vehicle"):
            v["nave"] = self._nave(f.vehicle.state)
            if f.HasField("weapons"):
                v["nave"]["armi"] = self._armi(f.weapons)
        if f.HasField("events"):
            v["eventi"] = [_EVENTO.get(e.type, "altro") for e in f.events.events]
        if f.game.HasField("debug"):
            v["debug"] = self._debug(f.game.debug)
        return v

    def _io(self, a):
        s, vt, env = a.state, a.vitals, a.environment
        loc = s.location if s.HasField("location") else None
        return {
            "nome": s.player_name or None, "saldo": int(s.uec_balance), "crimestat": int(s.crime_stat),
            "luogo": [_luogo(x) for x in loc.hierarchy] if loc else [],
            "giurisdizione": _luogo(loc.jurisdiction) if loc and loc.HasField("jurisdiction") else None,
            "armistizio": bool(loc.armistice_zone) if loc else False,
            "locomozione": _LOCO.get(s.locomotion), "ruolo": _RUOLO.get(s.crew_role), "posto": s.seat_name or None,
            "operatore": _opt(s, "operator_mode", _OPERATORE.get),
            "vitali": {"salute": _gauge(vt.health), "ossigeno": _gauge(vt.oxygen), "fame": _gauge(vt.hunger), "sete": _gauge(vt.thirst),
                       "temp": _gauge(vt.body_temperature), "battito": _r(vt.heart_rate, 1), "gravita": _r(vt.gravity, 3),
                       "pressione": _r(vt.pressure, 3), "ebbrezza": int(vt.intoxication_level)},
            "ambiente": {"temp_esterna": _r(env.external_temperature, 1), "radiazioni": _r(env.ambient_radiation_rate, 4),
                         "aria_respirabile": bool(env.breathable_atmosphere)},
        }

    def _tracciato(self, s):
        if not s.HasField("tracked_contract"):
            self._contratto_rev, self._contratto = None, None
            return None
        tc = s.tracked_contract
        if tc.HasField("details"):
            d = tc.details
            self._contratto = {"id": d.contract_id or None, "titolo": d.title, "committente": d.giver_name or None,
                               "obiettivo": d.current_objective.text if d.HasField("current_objective") else None,
                               "fatti": int(d.objectives_completed), "totale": int(d.objectives_total),
                               "scade_ms": _opt(d, "ends_at_unix_ms", int)}
            self._contratto_rev = int(tc.revision)
        elif int(tc.revision) != self._contratto_rev:
            return None  # revisione nuova senza dettagli ancora: meglio niente che dati vecchi
        return self._contratto

    def _nave(self, s):
        fl = s.flight if s.HasField("flight") else None
        ins = fl.instruments if fl else None
        qt = s.quantum_travel if s.HasField("quantum_travel") else None
        sp = s.annunciators if s.HasField("annunciators") else None
        pw = s.power if s.HasField("power") else None
        n = {
            "nome": s.name or s.class_name, "classe": s.class_name, "costruttore": s.manufacturer or None,
            "tipo": _TIPO.get(s.type), "luci": bool(s.lights_enabled),
            "porte": {"aperte": s.doors.open_state == T.VehicleDoorState.DOOR_OPEN_STATE_OPENED,
                      "bloccate": s.doors.lock_state == T.VehicleDoorState.DOOR_LOCK_STATE_LOCKED} if s.HasField("doors") else None,
            "scafo": _opt(s, "health", lambda x: _r(x, 4)),
            "scudi": {"livello": _r(s.shields.level), "facce": [_r(x) for x in s.shields.faces]} if s.HasField("shields") else None,
            "modo": _MODO.get(s.master_mode.mode) if s.HasField("master_mode") else None,
            "spool": bool(s.master_mode.spooled) if s.HasField("master_mode") else None,
            "spie": {k: _SPIA.get(getattr(sp, k), "?") for k in ("pwr", "wpn", "thr", "shld", "cool", "qdrv", "radr", "prox", "hit", "misl")} if sp else None,
            "power": {k: bool(getattr(pw, k)) for k in ("powerplants", "engines", "weapons", "coolers", "life_support",
                                                       "gravity_generators", "sensors", "shield_generators", "shield_emitters")} if pw else None,
            "volo": None, "qt": None,
        }
        if fl:
            st, se = fl.state, fl.settings
            n["volo"] = {
                "a_terra": bool(st.is_landed), "carrello": _opt(st, "gear", _DEPLOY.get), "vtol": _opt(st, "vtol", _DEPLOY.get),
                "velocita": _r(ins.speed, 1), "idrogeno": _r(ins.hydrogen_fuel), "quantum": _opt(ins, "quantum_fuel", lambda x: _r(x, 5)),
                "altitudine": _opt(ins, "altitude", lambda x: _r(x, 0)), "quota_radar": _r(ins.radar_altitude, 0),
                "vsi": _r(ins.vertical_speed_indicator, 1), "prua": _r(ins.heading, 1),
                "g": _r(ins.g_meter.current, 2) if ins.HasField("g_meter") else None,
                "g_max": _r(ins.g_meter.max, 2) if ins.HasField("g_meter") else None,
                "boost": _r(ins.boost.reserves), "boost_on": bool(ins.boost.engaged),
                "boost_uscita": _r(ins.boost.output), "boost_critico": bool(ins.boost.critical),
                "atmosfera": _r(ins.atmospheric_density, 4), "trasformazione": _opt(st, "transformation", _DEPLOY.get),
                "assist": {"coupled": _avail(se.ifcs_coupled), "cruise": _avail(se.ifcs_cruise_mode), "limiter": _avail(se.ifcs_speed_limiter),
                           "gsafe": _avail(se.ifcs_g_safe), "prossimita": _avail(se.ifcs_proximity_assist), "visione_notturna": bool(se.flight_light_amplification),
                           "esp": _avail(se.ifcs_esp), "gravita": _avail(se.ifcs_gravity_compensation), "stabilita": _avail(se.ifcs_stability),
                           "core": _avail(se.ifcs_core), "vento": _avail(se.ifcs_wind_compensation), "comando": _avail(se.ifcs_command_behaviour),
                           "atterraggio": _avail(se.ifcs_proximity_assist_landing)},
                "hud": {"avanzato_scm": bool(se.advanced_hud_enabled_scm), "avanzato_nav": bool(se.advanced_hud_enabled_nav),
                        "etichette": bool(se.advanced_hud_labels), "previsione_rotta": bool(se.course_prediction)},
            }
        if qt:
            n["qt"] = {"stato": _QT.get(qt.state), "spool": _r(qt.spool_ratio, 3), "calibrazione": _r(qt.calibration_ratio, 3),
                       "destinazione": _luogo(qt.destination) if qt.HasField("destination") else None,
                       "eta_s": _opt(qt, "eta_seconds", lambda x: _r(x, 1)), "distanza_m": _opt(qt, "remaining_distance_m", lambda x: round(x))}
        return n

    def _armi(self, w):
        st = w.settings
        return {"gruppo": w.preset_name or None, "gruppo_n": int(w.preset_index),
                "lista": [{"nome": x.name, "accesa": bool(x.is_powered), "pronta": bool(x.ready_to_fire), "nel_gruppo": bool(x.contained_in_preset)} for x in w.weapons],
                "contromisure": {_CM.get(c.type, "altro"): int(c.amount) for c in w.countermeasures},
                "gimbal_bloccati": bool(st.gimbals_locked), "fuoco_sfalsato": bool(st.staggered_fire)}

    def _debug(self, d):
        net = d.network if d.HasField("network") else None
        srv = d.server if d.HasField("server") else None
        return {"fps": _r(d.fps, 1), "frame_ms": _r(d.frame_time_ms, 2), "main_ms": _r(d.main_thread_ms, 2), "render_ms": _r(d.render_thread_ms, 2),
                "gpu_ms": _opt(d, "gpu_ms", lambda x: _r(x, 2)),
                "vram": [int(d.vram.used_mb), int(d.vram.budget_mb)] if d.HasField("vram") else None,
                "ping_ms": _r(net.ping_ms, 1) if net else None, "perdita": _r(net.packet_loss_percent, 2) if net else None,
                "server_fps": _r(srv.fps, 1) if srv else None, "server_scatti": int(srv.hitch_count) if srv else None,
                "shard": d.shard_name if d.HasField("shard_name") else (d.shard_id if d.HasField("shard_id") else None),
                "ora_universo": int(d.universe_time_unix_ms) or None}
