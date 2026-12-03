"""
Calendar Sync Trigger Module

Provides functions to trigger Firebase calendar synchronization
from the email extraction pipeline.

This module handles:
- Calling the backend sync API after emails are processed
- Tracking sync status
- Error handling and retries
"""

import os
import requests
from typing import Optional
from datetime import datetime, timezone

BACKEND_URL = os.environ.get('BACKEND_URL', 'http://localhost:5000')
SYNC_ENDPOINT = f'{BACKEND_URL}/api/calendars/sync'
PENDING_ENDPOINT = f'{BACKEND_URL}/api/calendars/sync/pending'


def trigger_sync(clinic_ids: Optional[list[str]] = None, dry_run: bool = False) -> dict:
    """
    Trigger a sync of mobile clinics to Firebase calendar.
    
    Args:
        clinic_ids: Optional list of specific clinic IDs to sync.
                   If None, syncs all approved clinics.
        dry_run: If True, preview what would be synced without saving.
    
    Returns:
        dict with keys: success, synced, failed, message, error
    
    Example:
        >>> result = trigger_sync()
        >>> if result['success']:
        ...     print(f"Synced {len(result['synced'])} clinics")
        ... else:
        ...     print(f"Sync failed: {result.get('error')}")
    """
    try:
        if clinic_ids:
            # Sync specific clinics
            payload = {'clinicIds': clinic_ids}
            response = requests.post(
                f'{BACKEND_URL}/api/calendars/sync/clinics',
                json=payload,
                timeout=30
            )
        else:
            # Sync all approved clinics
            params = {'dry_run': 'true' if dry_run else 'false'}
            response = requests.get(
                SYNC_ENDPOINT,
                params=params,
                timeout=30
            )
        
        response.raise_for_status()
        return response.json()
    
    except requests.exceptions.ConnectionError:
        return {
            'success': False,
            'error': f'Could not connect to backend at {BACKEND_URL}',
            'synced': [],
            'failed': []
        }
    except requests.exceptions.Timeout:
        return {
            'success': False,
            'error': 'Sync request timed out',
            'synced': [],
            'failed': []
        }
    except requests.exceptions.RequestException as e:
        return {
            'success': False,
            'error': f'Sync request failed: {str(e)}',
            'synced': [],
            'failed': []
        }


def get_pending_clinics() -> dict:
    """
    Get list of clinics pending sync to Firebase.
    
    Returns:
        dict with keys: success, count, clinics, error
    
    Example:
        >>> pending = get_pending_clinics()
        >>> if pending['success']:
        ...     print(f"{pending['count']} clinics pending sync")
    """
    try:
        response = requests.get(PENDING_ENDPOINT, timeout=10)
        response.raise_for_status()
        return response.json()
    except requests.exceptions.RequestException as e:
        return {
            'success': False,
            'error': str(e),
            'count': 0,
            'clinics': []
        }


def get_sync_status(clinic_id: str) -> dict:
    """
    Check if a specific clinic has been synced to Firebase.
    
    Args:
        clinic_id: The Supabase clinic ID
    
    Returns:
        dict with keys: success, clinic, error
    
    Example:
        >>> status = get_sync_status('clinic-123')
        >>> if status['clinic']['synced_to_firebase_at']:
        ...     print(f"Synced at {status['clinic']['synced_to_firebase_at']}")
    """
    try:
        response = requests.get(
            f'{BACKEND_URL}/api/calendars/sync/status/{clinic_id}',
            timeout=10
        )
        response.raise_for_status()
        return response.json()
    except requests.exceptions.RequestException as e:
        return {
            'success': False,
            'error': str(e)
        }


def auto_trigger_after_extraction(extraction_result: dict, supabase) -> dict:
    """
    Automatically trigger sync after email extraction completes.
    
    This is called from extract.py after emails are processed and
    clinics are saved to Supabase.
    
    Args:
        extraction_result: Result from extract.py with extraction details
        supabase: Supabase client instance
    
    Returns:
        dict with sync result or error info
    
    Example:
        >>> after_extract = auto_trigger_after_extraction(result, supabase)
        >>> if after_extract.get('success'):
        ...     print("Calendar updated!")
    """
    # Only proceed if extraction was successful
    if extraction_result.get('classification') != 'events':
        return {
            'success': False,
            'message': 'No events to sync',
            'skipped': True
        }
    
    # Get the email ID from extraction result
    email_id = extraction_result.get('email_id')
    if not email_id:
        return {
            'success': False,
            'error': 'No email_id in extraction result',
            'message': 'Cannot track sync without email reference'
        }
    
    try:
        # Fetch the clinics we just created for this email
        clinics_response = supabase.table('mobile_clinics').select('id').eq(
            'source_email_id', email_id
        ).execute()
        
        clinic_ids = [c['id'] for c in clinics_response.data] if clinics_response.data else []
        
        if not clinic_ids:
            return {
                'success': False,
                'error': 'No clinics found in database',
                'email_id': email_id
            }
        
        # Attempt sync
        print(f'\n[CalendarSync] Attempting to sync {len(clinic_ids)} clinic(s) for email {email_id}')
        result = trigger_sync(clinic_ids=clinic_ids)
        
        # Log the result
        sync_log = {
            'email_id': email_id,
            'clinic_ids': clinic_ids,
            'sync_result': result,
            'attempted_at': datetime.now(timezone.utc).isoformat()
        }
        
        return {
            **result,
            'sync_log': sync_log
        }
    
    except Exception as e:
        return {
            'success': False,
            'error': str(e),
            'email_id': email_id,
            'message': 'Exception during auto-sync trigger'
        }
