package com.abhaya.safety

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Bundle
import android.os.CancellationSignal
import android.os.CountDownTimer
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.widget.Button
import android.widget.CheckBox
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.SwitchCompat
import androidx.core.content.ContextCompat

/**
 * ABHAYA 2.0 Native Android SOS Companion.
 *
 * Platform honesty:
 * - Third-party Android apps cannot intercept hardware power-button presses (KEYCODE_POWER)
 *   or override the OS triple-power-button Emergency SOS trigger.
 * - Supported triggers implemented here:
 *   1) Deep link to Android OS Safety & Emergency settings (hardware SOS + India 112).
 *   2) Quick Settings tile (SosTriggerTileService) accessible from shade / lock screen.
 *   3) Home screen widget (SosAppWidgetProvider) & long-press app shortcut.
 *   4) Hold-to-SOS button (1.5s hold) inside the app.
 *   5) Opt-in foreground-only triple Volume-Down press (works only while this screen is open).
 * - Uses Intent.ACTION_SENDTO (smsto:) and Intent.ACTION_DIAL (tel:) so the user always
 *   confirms SMS sending and calls. Never reports messages or calls as delivered automatically.
 */
class MainActivity : AppCompatActivity() {

    private lateinit var btnHoldSos: Button
    private lateinit var tvHoldHint: TextView
    private lateinit var btnOpenSystemSos: Button
    private lateinit var switchVolumeTrigger: SwitchCompat
    private lateinit var cardCountdown: LinearLayout
    private lateinit var tvCountdownSeconds: TextView
    private lateinit var btnCancelCountdown: Button
    private lateinit var cardActiveSos: LinearLayout
    private lateinit var tvLocationStatus: TextView
    private lateinit var tvDeliveryStatus: TextView
    private lateinit var btnPrepareBulkSms: Button
    private lateinit var btnDial112: Button
    private lateinit var btnEndSos: Button
    private lateinit var activeContactsContainer: LinearLayout
    private lateinit var contactsContainer: LinearLayout

    private val mainHandler = Handler(Looper.getMainLooper())
    private var holdRunnable: Runnable? = null
    private var countdownTimer: CountDownTimer? = null
    private var locationSignal: CancellationSignal? = null
    private var isSosActive = false
    private var currentLocation: SosLocationResult? = null
    private var pendingSosLocationAfterPermission = false

    private val volumeDownTimestamps = ArrayDeque<Long>()
    private var volumeTriggerEnabled = false

    private val locationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { grants ->
        val granted = grants[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            grants[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        if (granted) {
            if (isSosActive || pendingSosLocationAfterPermission) {
                pendingSosLocationAfterPermission = false
                refreshLocation()
            } else {
                Toast.makeText(this, R.string.toast_location_granted, Toast.LENGTH_SHORT).show()
            }
        } else {
            pendingSosLocationAfterPermission = false
            tvLocationStatus.text = getString(R.string.location_permission_denied)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_main)

        bindViews()
        setupPreferences()
        setupListeners()
        renderContacts()
        handleTriggerIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleTriggerIntent(intent)
    }

    private fun bindViews() {
        btnHoldSos = findViewById(R.id.btn_hold_sos)
        tvHoldHint = findViewById(R.id.tv_hold_hint)
        btnOpenSystemSos = findViewById(R.id.btn_open_system_sos)
        switchVolumeTrigger = findViewById(R.id.switch_volume_trigger)
        cardCountdown = findViewById(R.id.card_countdown)
        tvCountdownSeconds = findViewById(R.id.tv_countdown_seconds)
        btnCancelCountdown = findViewById(R.id.btn_cancel_countdown)
        cardActiveSos = findViewById(R.id.card_active_sos)
        tvLocationStatus = findViewById(R.id.tv_location_status)
        tvDeliveryStatus = findViewById(R.id.tv_delivery_status)
        btnPrepareBulkSms = findViewById(R.id.btn_prepare_bulk_sms)
        btnDial112 = findViewById(R.id.btn_dial_112)
        btnEndSos = findViewById(R.id.btn_end_sos)
        activeContactsContainer = findViewById(R.id.active_contacts_container)
        contactsContainer = findViewById(R.id.contacts_container)
    }

    private fun setupPreferences() {
        val prefs = getSharedPreferences(PREFS_SETTINGS, MODE_PRIVATE)
        volumeTriggerEnabled = prefs.getBoolean(KEY_VOLUME_TRIGGER, false)
        switchVolumeTrigger.isChecked = volumeTriggerEnabled
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun setupListeners() {
        btnOpenSystemSos.setOnClickListener {
            val opened = SosTriggerHelper.openSystemEmergencySosSettings(this)
            if (!opened) {
                Toast.makeText(this, R.string.toast_settings_unavailable, Toast.LENGTH_LONG).show()
            }
        }

        switchVolumeTrigger.setOnCheckedChangeListener { _, isChecked ->
            volumeTriggerEnabled = isChecked
            volumeDownTimestamps.clear()
            getSharedPreferences(PREFS_SETTINGS, MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_VOLUME_TRIGGER, isChecked)
                .apply()
        }

        // Hold for 1.5s to prevent accidental pocket triggers
        btnHoldSos.setOnTouchListener { _, event ->
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    if (!isSosActive && countdownTimer == null) {
                        tvHoldHint.text = getString(R.string.hold_progress)
                        SosTriggerHelper.vibratePulse(this, 45L)
                        val runnable = Runnable {
                            holdRunnable = null
                            startSosCountdown()
                        }
                        holdRunnable = runnable
                        mainHandler.postDelayed(runnable, HOLD_DURATION_MS)
                    }
                    true
                }
                MotionEvent.ACTION_UP, MotionEvent.ACTION_CANCEL -> {
                    cancelHold()
                    true
                }
                else -> false
            }
        }

        btnCancelCountdown.setOnClickListener {
            cancelCountdown(showFeedback = true)
        }

        btnPrepareBulkSms.setOnClickListener {
            openBulkSmsDraft()
        }

        btnDial112.setOnClickListener {
            openDialer("112", getString(R.string.label_official_112))
        }

        btnEndSos.setOnClickListener {
            endActiveSos()
        }
    }

    private fun handleTriggerIntent(intent: Intent?) {
        val shouldStart = intent?.getBooleanExtra(
            SosTriggerHelper.EXTRA_START_SOS_COUNTDOWN,
            false
        ) == true || intent?.data?.scheme == "abhaya"

        if (shouldStart) {
            intent?.removeExtra(SosTriggerHelper.EXTRA_START_SOS_COUNTDOWN)
            if (!isSosActive && countdownTimer == null) {
                startSosCountdown()
            }
        }
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (volumeTriggerEnabled &&
            keyCode == KeyEvent.KEYCODE_VOLUME_DOWN &&
            event?.repeatCount == 0 &&
            !isSosActive &&
            countdownTimer == null
        ) {
            val now = System.currentTimeMillis()
            while (volumeDownTimestamps.isNotEmpty() &&
                now - volumeDownTimestamps.first() > TRIPLE_PRESS_WINDOW_MS
            ) {
                volumeDownTimestamps.removeFirst()
            }
            volumeDownTimestamps.addLast(now)
            if (volumeDownTimestamps.size >= 3) {
                volumeDownTimestamps.clear()
                startSosCountdown()
                return true
            }
        }
        return super.onKeyDown(keyCode, event)
    }

    private fun cancelHold() {
        holdRunnable?.let { mainHandler.removeCallbacks(it) }
        holdRunnable = null
        if (!isSosActive && countdownTimer == null) {
            tvHoldHint.text = getString(R.string.hold_instruction)
        }
    }

    private fun startSosCountdown() {
        cancelHold()
        cardCountdown.visibility = View.VISIBLE
        btnHoldSos.isEnabled = false
        tvCountdownSeconds.text = COUNTDOWN_SECONDS.toString()
        SosTriggerHelper.vibratePulse(this, 160L)

        countdownTimer?.cancel()
        countdownTimer = object : CountDownTimer(COUNTDOWN_SECONDS * 1000L, 1000L) {
            override fun onTick(millisUntilFinished: Long) {
                val secs = ((millisUntilFinished + 999L) / 1000L).toInt().coerceAtLeast(1)
                tvCountdownSeconds.text = secs.toString()
                SosTriggerHelper.vibratePulse(this@MainActivity, 90L)
            }

            override fun onFinish() {
                countdownTimer = null
                cardCountdown.visibility = View.GONE
                activateSos()
            }
        }.start()
    }

    private fun cancelCountdown(showFeedback: Boolean) {
        countdownTimer?.cancel()
        countdownTimer = null
        cardCountdown.visibility = View.GONE
        btnHoldSos.isEnabled = true
        tvHoldHint.text = getString(R.string.hold_instruction)
        if (showFeedback) {
            Toast.makeText(this, R.string.toast_sos_cancelled, Toast.LENGTH_SHORT).show()
        }
    }

    private fun activateSos() {
        isSosActive = true
        currentLocation = null
        cardActiveSos.visibility = View.VISIBLE
        btnHoldSos.isEnabled = false
        tvHoldHint.text = getString(R.string.sos_active_hint)
        tvDeliveryStatus.text = getString(R.string.delivery_honest_idle)
        SosTriggerHelper.vibratePulse(this, 400L)

        renderActiveContacts()

        if (LocationHelper.hasLocationPermission(this)) {
            refreshLocation()
        } else {
            pendingSosLocationAfterPermission = true
            tvLocationStatus.text = getString(R.string.location_requesting_permission)
            locationPermissionLauncher.launch(
                arrayOf(
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
                )
            )
        }
    }

    private fun refreshLocation() {
        locationSignal?.cancel()
        tvLocationStatus.text = getString(R.string.location_fetching)
        locationSignal = LocationHelper.fetchBestLocation(this) { result ->
            locationSignal = null
            currentLocation = result
            tvLocationStatus.text = if (result != null) {
                val kind = if (result.isLastKnown) {
                    getString(R.string.location_kind_last_known)
                } else {
                    getString(R.string.location_kind_live)
                }
                getString(
                    R.string.location_ready_format,
                    kind,
                    result.latitude,
                    result.longitude,
                    result.accuracyMeters
                )
            } else {
                getString(R.string.location_unavailable)
            }
        }
    }

    private fun endActiveSos() {
        locationSignal?.cancel()
        locationSignal = null
        pendingSosLocationAfterPermission = false
        isSosActive = false
        currentLocation = null
        cardActiveSos.visibility = View.GONE
        btnHoldSos.isEnabled = true
        tvHoldHint.text = getString(R.string.hold_instruction)
        Toast.makeText(this, R.string.toast_sos_ended, Toast.LENGTH_SHORT).show()
    }

    private fun openBulkSmsDraft() {
        val personal = ContactStore.loadAllSlots(this)
            .filterNotNull()
            .filter { !it.isEmergencyService && it.phone != "112" }

        if (personal.isEmpty()) {
            tvDeliveryStatus.text = getString(R.string.error_no_personal_contacts)
            Toast.makeText(this, R.string.error_no_personal_contacts, Toast.LENGTH_LONG).show()
            return
        }

        val message = SosTriggerHelper.buildEmergencyMessage(currentLocation)
        val intent = SosTriggerHelper.createBulkSmsIntent(personal, message)
        if (intent == null) {
            tvDeliveryStatus.text = getString(R.string.error_no_personal_contacts)
            return
        }

        try {
            startActivity(intent)
            tvDeliveryStatus.text = getString(R.string.delivery_sms_opened_format, personal.size)
        } catch (_: ActivityNotFoundException) {
            tvDeliveryStatus.text = getString(R.string.error_no_sms_app)
        }
    }

    private fun openSingleSmsDraft(contact: TrustedContactSlot) {
        val message = SosTriggerHelper.buildEmergencyMessage(currentLocation)
        val intent = SosTriggerHelper.createSingleSmsIntent(contact.phone, message)
        try {
            startActivity(intent)
            tvDeliveryStatus.text = getString(R.string.delivery_single_sms_opened_format, contact.name)
        } catch (_: ActivityNotFoundException) {
            tvDeliveryStatus.text = getString(R.string.error_no_sms_app)
        }
    }

    private fun openDialer(phone: String, label: String) {
        try {
            startActivity(SosTriggerHelper.createDialIntent(phone))
            tvDeliveryStatus.text = getString(R.string.delivery_dialer_opened_format, label)
        } catch (_: ActivityNotFoundException) {
            tvDeliveryStatus.text = getString(R.string.error_no_dialer_app)
        }
    }

    private fun renderActiveContacts() {
        activeContactsContainer.removeAllViews()
        val slots = ContactStore.loadAllSlots(this)
        val anySaved = slots.any { it != null }
        if (!anySaved) {
            val empty = TextView(this).apply {
                text = getString(R.string.active_contacts_empty)
                setTextColor(ContextCompat.getColor(this@MainActivity, R.color.abhaya_text_muted))
                textSize = 13f
            }
            activeContactsContainer.addView(empty)
            return
        }

        for (slotIndex in 1..3) {
            val contact = slots[slotIndex - 1] ?: continue
            val row = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                setPadding(0, dp(6), 0, dp(6))
            }
            val info = TextView(this).apply {
                layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
                val badge = if (contact.isEmergencyService) "Official" else "Trusted"
                text = "Slot $slotIndex ($badge): ${contact.name}\n${contact.phone}"
                setTextColor(ContextCompat.getColor(this@MainActivity, R.color.abhaya_text))
                textSize = 13f
            }
            val btnCall = Button(this).apply {
                text = getString(R.string.btn_call)
                isAllCaps = false
                setOnClickListener { openDialer(contact.phone, contact.name) }
            }
            row.addView(info)
            row.addView(btnCall)
            if (!contact.isEmergencyService) {
                val btnSms = Button(this).apply {
                    text = getString(R.string.btn_sms)
                    isAllCaps = false
                    setOnClickListener { openSingleSmsDraft(contact) }
                }
                row.addView(btnSms)
            }
            activeContactsContainer.addView(row)
        }
    }

    private fun renderContacts() {
        contactsContainer.removeAllViews()
        val slots = ContactStore.loadAllSlots(this)

        for (slotNumber in 1..3) {
            val contact = slots[slotNumber - 1]
            val card = LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setBackgroundColor(ContextCompat.getColor(this@MainActivity, R.color.abhaya_surface))
                setPadding(dp(14), dp(12), dp(14), dp(12))
                layoutParams = LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT,
                    LinearLayout.LayoutParams.WRAP_CONTENT
                ).apply { bottomMargin = dp(10) }
            }

            val title = TextView(this).apply {
                text = when (slotNumber) {
                    1 -> getString(R.string.slot_1_title)
                    2 -> getString(R.string.slot_2_title)
                    else -> getString(R.string.slot_3_title)
                }
                setTextColor(ContextCompat.getColor(this@MainActivity, R.color.abhaya_accent))
                textSize = 12f
            }
            val detail = TextView(this).apply {
                text = if (contact != null) {
                    val kind = if (contact.isEmergencyService) {
                        getString(R.string.badge_official_service)
                    } else {
                        getString(R.string.badge_personal_contact)
                    }
                    "${contact.name}  •  $kind\n${contact.phone}  (${contact.relationship})"
                } else {
                    getString(R.string.slot_empty)
                }
                setTextColor(
                    ContextCompat.getColor(
                        this@MainActivity,
                        if (contact != null) R.color.abhaya_text else R.color.abhaya_text_muted
                    )
                )
                textSize = 14f
                setPadding(0, dp(4), 0, dp(8))
            }

            val actions = LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
            }
            val btnEdit = Button(this).apply {
                text = if (contact != null) getString(R.string.btn_edit) else getString(R.string.btn_add)
                isAllCaps = false
                setOnClickListener { showEditContactDialog(slotNumber, contact) }
            }
            actions.addView(btnEdit)

            if (contact != null) {
                val btnRemove = Button(this).apply {
                    text = getString(R.string.btn_remove)
                    isAllCaps = false
                    setOnClickListener {
                        ContactStore.clearSlot(this@MainActivity, slotNumber)
                        renderContacts()
                        if (isSosActive) renderActiveContacts()
                    }
                }
                actions.addView(btnRemove)
            }

            card.addView(title)
            card.addView(detail)
            card.addView(actions)
            contactsContainer.addView(card)
        }
    }

    private fun showEditContactDialog(slot: Int, existing: TrustedContactSlot?) {
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(12), dp(20), dp(8))
        }

        val cb112 = if (slot == 3) {
            CheckBox(this).apply {
                text = getString(R.string.dialog_use_112)
                isChecked = existing?.isEmergencyService == true
            }
        } else {
            null
        }

        val etName = EditText(this).apply {
            hint = getString(R.string.dialog_name_hint)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_WORDS
            setText(if (existing?.isEmergencyService == true) "" else existing?.name.orEmpty())
        }
        val etPhone = EditText(this).apply {
            hint = getString(R.string.dialog_phone_hint)
            inputType = InputType.TYPE_CLASS_PHONE
            setText(if (existing?.isEmergencyService == true) "" else existing?.phone.orEmpty())
        }
        val etRel = EditText(this).apply {
            hint = getString(R.string.dialog_relationship_hint)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_CAP_WORDS
            setText(if (existing?.isEmergencyService == true) "" else existing?.relationship.orEmpty())
        }

        fun update112Mode(use112: Boolean) {
            etName.isEnabled = !use112
            etPhone.isEnabled = !use112
            etRel.isEnabled = !use112
            val alpha = if (use112) 0.45f else 1f
            etName.alpha = alpha
            etPhone.alpha = alpha
            etRel.alpha = alpha
        }

        if (cb112 != null) {
            container.addView(cb112)
            update112Mode(cb112.isChecked)
            cb112.setOnCheckedChangeListener { _, checked -> update112Mode(checked) }
        }
        container.addView(etName)
        container.addView(etPhone)
        container.addView(etRel)

        val dialog = AlertDialog.Builder(this)
            .setTitle(getString(R.string.dialog_slot_title_format, slot))
            .setView(container)
            .setPositiveButton(R.string.btn_save, null)
            .setNegativeButton(R.string.btn_cancel, null)
            .create()

        dialog.setOnShowListener {
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener {
                val use112 = cb112?.isChecked == true
                val candidate = if (use112) {
                    TrustedContactSlot(
                        slot = 3,
                        name = "India Emergency Helpline (ERSS)",
                        phone = "112",
                        relationship = "Official Emergency Service",
                        isEmergencyService = true
                    )
                } else {
                    TrustedContactSlot(
                        slot = slot,
                        name = etName.text.toString(),
                        phone = etPhone.text.toString(),
                        relationship = etRel.text.toString(),
                        isEmergencyService = false
                    )
                }

                val saved = ContactStore.saveSlot(this, candidate)
                if (saved.isSuccess) {
                    renderContacts()
                    if (isSosActive) renderActiveContacts()
                    dialog.dismiss()
                } else {
                    Toast.makeText(
                        this,
                        saved.exceptionOrNull()?.message ?: getString(R.string.error_invalid_contact),
                        Toast.LENGTH_LONG
                    ).show()
                }
            }
        }
        dialog.show()
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    override fun onDestroy() {
        holdRunnable?.let { mainHandler.removeCallbacks(it) }
        holdRunnable = null
        countdownTimer?.cancel()
        countdownTimer = null
        locationSignal?.cancel()
        locationSignal = null
        super.onDestroy()
    }

    companion object {
        private const val PREFS_SETTINGS = "abhaya_sos_settings_v1"
        private const val KEY_VOLUME_TRIGGER = "volume_trigger_enabled"
        private const val HOLD_DURATION_MS = 1500L
        private const val COUNTDOWN_SECONDS = 5
        private const val TRIPLE_PRESS_WINDOW_MS = 1500L
    }
}
