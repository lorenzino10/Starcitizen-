"""SIMULATORE: finge di essere Star Citizen sulla porta della telemetria, con un giro di consegne
finto (Port Tressler -> ARC-L1 -> Area18 -> ...). Serve a provare NAVCOM senza il gioco
(avvia_telemetria.bat prova) e ai test. Controlla la passphrase come il gioco."""
from __future__ import annotations

import time
from concurrent import futures

import grpc

from . import _GEN  # noqa: F401
from sc.game.telemetry.v1 import api_pb2, api_pb2_grpc
from sc.game.telemetry.v1 import types_pb2 as T

# (nome mostrato, id record, catena sopra)  - nomi come li mostra il gioco
GIRO = [
    ("Port Tressler", "Stanton2_L1_Station", ["Stanton", "microTech"]),
    ("ARC-L1 Wide Forest Station", "Stanton3_L1_Station", ["Stanton", "ArcCorp"]),
    ("Area18", "Stanton3_Area18", ["Stanton", "ArcCorp"]),
    ("Everus Harbor", "Stanton1_Station", ["Stanton", "Hurston"]),
    ("Lorville", "Stanton1_Lorville", ["Stanton", "Hurston"]),
]
DIST_M = [26.4e9, 0.9e9, 41.8e9, 0.4e9, 28.0e9]


def _nome(n, i):
    return T.LocationName(id=i, display_name=n)


class Copione:
    """Stato del giro in funzione del tempo: fermo 8 s, allinea 3 s, viaggio `viaggio_s` s, raffredda 2 s."""

    NAVI = {"liberator": ("Anvil Liberator", "ANVL_Liberator", "Anvil Aerospace"),
            "ironclad": ("Drake Ironclad", "DRAK_Ironclad", "Drake Interplanetary"),
            "eclipse": ("Aegis Eclipse", "AEGS_Eclipse", "Aegis Dynamics")}

    def __init__(self, viaggio_s=20.0, fermo_s=8.0, incidente=False, nave="liberator"):
        self.viaggio_s, self.fermo_s, self.incidente = viaggio_s, fermo_s, incidente
        self.nave = self.NAVI.get(nave, self.NAVI["liberator"])
        self.t0 = time.monotonic()
        self.seq = 0
        # tasti della PLANCIA (solo nel simulatore cambiano qualcosa che si vede subito)
        self.tasti = {"v_lights": True, "v_toggle_all_doors": False, "v_toggle_all_doorlocks": True}
        # assistenze: il tasto che le cambia -> campo del gioco (come in gioco, il tasto inverte lo stato)
        self.assist = {"ifcs_coupled": True, "ifcs_esp": True, "ifcs_gravity_compensation": True, "ifcs_stability": True, "ifcs_core": True,
                       "ifcs_wind_compensation": True, "ifcs_speed_limiter": True, "ifcs_proximity_assist": False, "ifcs_g_safe": False,
                       "ifcs_command_behaviour": False}
        self.power = {"powerplants": True, "engines": True, "weapons": False, "coolers": True, "life_support": True,
                      "gravity_generators": True, "sensors": True, "shield_generators": True, "shield_emitters": True}

    def frame(self, ora=None):
        ora = time.monotonic() if ora is None else ora
        ciclo = self.fermo_s + 3 + self.viaggio_s + 2
        dt = ora - self.t0
        k, r = int(dt // ciclo), dt % ciclo
        i, j = k % len(GIRO), (k + 1) % len(GIRO)
        self.seq += 1
        f = api_pb2.TelemetryStreamResponse()
        f.header.sequence = self.seq
        f.header.game_time_unix_ms = int(time.time() * 1000)
        f.game.state = T.GAME_STATE_IN_GAME
        f.game.game_mode = "SC_Default"
        a = f.actor
        a.vitals.health.current, a.vitals.health.max = 92, 100
        a.vitals.oxygen.current, a.vitals.oxygen.max = 98, 100
        a.vitals.hunger.current, a.vitals.hunger.max = 40, 100
        a.vitals.thirst.current, a.vitals.thirst.max = 30, 100
        a.vitals.body_temperature.current, a.vitals.body_temperature.max = 37.0, 42
        a.vitals.heart_rate = 80
        a.vitals.gravity, a.vitals.pressure = 1.0, 1.0
        a.environment.external_temperature, a.environment.ambient_radiation_rate, a.environment.breathable_atmosphere = 21.5, 0.0004, True
        s = a.state
        s.player_name = "Pilota_prova"
        s.locomotion = T.ACTOR_LOCOMOTION_STATE_SEATED
        s.crew_role = T.ACTOR_CREW_ROLE_PILOT
        s.seat_name = "Pilota"
        s.operator_mode = T.ACTOR_OPERATOR_MODE_FLIGHT
        s.uec_balance = 4_218_630 + 150_000 * k
        viaggio = self.fermo_s + 3 <= r < self.fermo_s + 3 + self.viaggio_s
        if not viaggio:
            dove = GIRO[i] if r < self.fermo_s + 3 else GIRO[j]
            for n in dove[2]:
                s.location.hierarchy.append(_nome(n, n))
            s.location.hierarchy.append(_nome(dove[0], dove[1]))
            s.location.jurisdiction.CopyFrom(_nome("UEE", "UEE"))
            s.location.armistice_zone = True
        else:
            s.location.hierarchy.append(_nome("Stanton", "Stanton"))
        s.tracked_contract.revision = 1 + k
        if self.seq % 40 == 1:
            d = s.tracked_contract.details
            d.contract_id, d.title, d.giver_name = "prova", f"Consegna a {GIRO[j][0]}", "Covalex"
            d.current_objective.text = f"Consegna il carico a {GIRO[j][0]}"
            d.objectives_completed, d.objectives_total = 1, 3
        v = f.vehicle.state
        v.name, v.class_name, v.manufacturer = self.nave
        v.type = T.VEHICLE_TYPE_SPACESHIP
        v.lights_enabled = self.tasti["v_lights"]
        v.doors.open_state = T.VehicleDoorState.DOOR_OPEN_STATE_OPENED if self.tasti["v_toggle_all_doors"] else T.VehicleDoorState.DOOR_OPEN_STATE_CLOSED
        v.doors.lock_state = T.VehicleDoorState.DOOR_LOCK_STATE_LOCKED if self.tasti["v_toggle_all_doorlocks"] else T.VehicleDoorState.DOOR_LOCK_STATE_UNLOCKED
        v.health = 0.86
        facce = [0.92, 0.61, 0.88, 0.97]
        for spia in ("pwr", "wpn", "thr", "shld", "cool", "qdrv", "radr", "prox", "hit", "misl"):
            setattr(v.annunciators, spia, T.VehicleAnnunciator.ANNUNCIATOR_STATE_NOMINAL)
        # ogni 5 giri (con incidente=True): attacco da dietro mentre sei fermo, la nave crolla
        if self.incidente and k % 5 == 4 and r < self.fermo_s:
            x = r / self.fermo_s
            facce = [max(0.0, facce[0] - x * 0.5), max(0.0, facce[1] - x * 1.5), max(0.0, facce[2] - x), facce[3] - x * 0.3]
            v.health = max(0.0, 0.86 - max(0.0, x - 0.4) * 1.6)
            v.annunciators.hit = T.VehicleAnnunciator.ANNUNCIATOR_STATE_MAJOR_FLASHING
            v.annunciators.shld = T.VehicleAnnunciator.ANNUNCIATOR_STATE_MINOR_ON
        v.shields.level = sum(facce) / 4
        v.shields.faces.extend(facce)
        v.master_mode.mode = T.VEHICLE_MASTER_MODE_NAVIGATION
        v.master_mode.spooled = True
        for nome, x in self.power.items():
            setattr(v.power, nome, x)
        se = v.flight.settings
        for nome, x in self.assist.items():
            getattr(se, nome).enabled = True
            getattr(se, nome).active = x
        se.advanced_hud_enabled_nav = se.course_prediction = True
        v.flight.state.gear = T.VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED
        w = f.weapons
        w.preset_index, w.preset_name = 0, "Tutte le armi"
        for nome, pronta in (("Size 4 laser repeater", True), ("Size 4 laser repeater", True), ("Torretta Size 3", False)):
            w.weapons.add(name=nome, is_powered=self.power["weapons"], ready_to_fire=pronta and self.power["weapons"], contained_in_preset=True)
        w.countermeasures.add(type=T.Countermeasures.COUNTERMEASURE_TYPE_DECOY, amount=24)
        w.countermeasures.add(type=T.Countermeasures.COUNTERMEASURE_TYPE_NOISE, amount=6)
        ins = v.flight.instruments
        fuel = max(0.05, 0.95 - 0.004e-9 * sum(DIST_M[: k % len(GIRO)]))
        ins.hydrogen_fuel = 0.74
        ins.speed = 210 if not viaggio else 0.2 * 299_792_458
        ins.heading = 147
        ins.altitude, ins.radar_altitude, ins.vertical_speed_indicator, ins.atmospheric_density = 1840, 1210, -3.5, 0.0
        ins.g_meter.current, ins.g_meter.max = 1.1, 3.4
        ins.boost.reserves, ins.boost.output = 0.82, 0.0
        qt = v.quantum_travel
        if r < self.fermo_s:
            qt.state = T.QUANTUM_TRAVEL_STATE_IDLE
            v.flight.state.is_landed = False
        elif r < self.fermo_s + 3:
            qt.state = T.QUANTUM_TRAVEL_STATE_ALIGNING
            qt.spool_ratio = qt.calibration_ratio = (r - self.fermo_s) / 3
            qt.destination.CopyFrom(_nome(GIRO[j][0], GIRO[j][1]))
        elif viaggio:
            p = (r - self.fermo_s - 3) / self.viaggio_s
            qt.state = T.QUANTUM_TRAVEL_STATE_TRAVELING
            qt.spool_ratio = qt.calibration_ratio = 1
            qt.destination.CopyFrom(_nome(GIRO[j][0], GIRO[j][1]))
            qt.eta_seconds = self.viaggio_s * (1 - p)
            qt.remaining_distance_m = DIST_M[i] * (1 - p)
            fuel -= 0.004e-9 * DIST_M[i] * p
        else:
            qt.state = T.QUANTUM_TRAVEL_STATE_COOLDOWN
            fuel -= 0.004e-9 * DIST_M[i]
        ins.quantum_fuel = max(0.0, fuel)
        dbg = f.game.debug
        dbg.fps, dbg.frame_time_ms, dbg.main_thread_ms, dbg.render_thread_ms, dbg.gpu_ms = 62, 16.1, 9.8, 7.2, 12.4
        dbg.network.ping_ms = 41
        dbg.server.fps = 29
        dbg.shard_name = "EUW 042 (simulato)"
        return f


class Servizio(api_pb2_grpc.GameTelemetryServiceServicer):
    def __init__(self, passphrase, hz=20, copione=None):
        self.passphrase, self.hz = passphrase, hz
        self.copione = copione or Copione()

    def _ok(self, context):
        meta = dict(context.invocation_metadata())
        if meta.get("authorization") != f"Bearer {self.passphrase}":
            context.abort(grpc.StatusCode.UNAUTHENTICATED, "passphrase mancante o sbagliata")

    def TelemetryStream(self, request, context):
        self._ok(context)
        while context.is_active():
            yield self.copione.frame()
            time.sleep(1 / self.hz)

    AZIONI = [("v_lights", "vehicle"), ("v_self_destruct", "vehicle"), ("v_starmap", "player"), ("tractor_beam_vehicle_increase_distance", "vehicle_tractor_beam"), ("tractor_beam_vehicle_decrease_distance", "vehicle_tractor_beam"), ("v_toggle_all_doors", "vehicle"), ("v_toggle_all_doorlocks", "vehicle"),
              ("v_toggle_landing_system", "vehicle"), ("v_vtol_toggle", "vehicle"), ("v_power_toggle_shields", "power"),
              ("v_power_toggle_thrusters", "power"), ("v_power_toggle_weapons", "power"), ("v_ifcs_speed_limiter_toggle", "flight"),
              ("v_ifcs_proximity_assist_toggle", "flight"), ("v_ifcs_toggle_gforce_safety", "flight"), ("v_invoke_ping", "radar"),
              ("v_flightready", "spaceship_general"), ("v_power_set_on", "power"), ("v_power_set_off", "power"),
              ("v_power_set_shields_on", "power"), ("v_power_set_shields_off", "power"), ("v_power_set_thrusters_on", "power"),
              ("v_power_set_thrusters_off", "power"), ("v_power_set_weapons_on", "power"), ("v_power_set_weapons_off", "power"),
              ("v_target_hail", "spaceship_target_hailing"), ("v_atc_request", "spaceship_movement"),
              ("v_atc_loading_area_request", "spaceship_movement"), ("v_toggle_docking_request", "spaceship_docking"),
              ("v_toggle_qdrive_engagement", "spaceship_quantum"), ("v_master_mode_set_nav", "spaceship_movement"),
              ("v_master_mode_set_scm", "spaceship_movement"), ("v_master_mode_cycle", "spaceship_movement"),
              ("v_ifcs_wind_compensation_toggle", "spaceship_movement"), ("v_ifcs_stability_toggle", "spaceship_movement"),
              ("v_ifcs_toggle_esp", "spaceship_movement"), ("v_ifcs_gravity_compensation_toggle", "spaceship_movement"),
              ("v_ifcs_vector_decoupling_toggle", "spaceship_movement"), ("v_flight_advanced_hud_toggle", "spaceship_movement"),
              ("v_light_amplification_toggle", "seat_general"), ("v_set_flight_mode", "seat_general"), ("v_set_guns_mode", "seat_general"),
              ("v_set_mining_mode", "seat_general"), ("v_set_scan_mode", "seat_general"), ("v_set_quantum_mode", "seat_general"),
              ("v_toggle_mining_laser_type", "spaceship_mining"), ("v_mining_use_consumable1", "spaceship_mining"),
              ("v_mining_use_consumable2", "spaceship_mining"), ("v_mining_use_consumable3", "spaceship_mining"),
              ("v_jettison_volatile_cargo", "spaceship_mining"), ("v_scanning_trigger_scan", "spaceship_scanning"),
              ("v_weapon_gimbals_state_toggle", "spaceship_weapons"), ("v_weapon_staggered_fire_toggle", "spaceship_weapons"),
              ("toggleEquipHelmet", "player"), ("toggle_flashlight", "player"), ("visor_wipe", "player")]

    def ListTriggerableActions(self, request, context):
        self._ok(context)
        return api_pb2.ListTriggerableActionsResponse(actions=[api_pb2.TriggerableAction(action_name=a, category=c, holdable=a in ("v_invoke_ping", "v_scanning_trigger_scan")) for a, c in self.AZIONI])

    ASSIST_TASTI = {"v_ifcs_vector_decoupling_toggle": "ifcs_coupled", "v_ifcs_toggle_esp": "ifcs_esp", "v_ifcs_gravity_compensation_toggle": "ifcs_gravity_compensation",
                    "v_ifcs_stability_toggle": "ifcs_stability", "v_ifcs_core_toggle": "ifcs_core", "v_ifcs_wind_compensation_toggle": "ifcs_wind_compensation",
                    "v_ifcs_speed_limiter_toggle": "ifcs_speed_limiter", "v_ifcs_proximity_assist_toggle": "ifcs_proximity_assist",
                    "v_ifcs_toggle_gforce_safety": "ifcs_g_safe", "v_ifcs_command_toggle": "ifcs_command_behaviour"}

    def TriggerGameAction(self, request, context):
        self._ok(context)
        a = request.action_name
        if a not in {x for x, _ in self.AZIONI}:
            return api_pb2.TriggerGameActionResponse(status=api_pb2.TRIGGER_GAME_ACTION_STATUS_UNKNOWN_ACTION)
        if a in self.copione.tasti:
            self.copione.tasti[a] = not self.copione.tasti[a]
        campo = self.ASSIST_TASTI.get(a)
        if campo:
            self.copione.assist[campo] = not self.copione.assist[campo]
        pw = self.copione.power
        if a in ("v_flightready", "v_power_set_on"):
            for k in pw:
                pw[k] = True
        elif a == "v_power_set_off":
            for k in pw:
                pw[k] = False
        elif a.startswith("v_power_set_"):
            _, _, _, cosa, su = a.split("_")
            for k in {"shields": ("shield_generators", "shield_emitters"), "thrusters": ("engines",), "weapons": ("weapons",)}.get(cosa, ()):
                pw[k] = su == "on"
        return api_pb2.TriggerGameActionResponse(status=api_pb2.TRIGGER_GAME_ACTION_STATUS_OK, message=f"{a} (simulato)")


def avvia(porta=2942, passphrase="prova", hz=20, copione=None):
    copione = copione or Copione(incidente=True)
    server = grpc.server(futures.ThreadPoolExecutor(max_workers=8))
    api_pb2_grpc.add_GameTelemetryServiceServicer_to_server(Servizio(passphrase, hz, copione), server)
    porta = server.add_insecure_port(f"127.0.0.1:{porta}")
    server.start()
    return server, porta
